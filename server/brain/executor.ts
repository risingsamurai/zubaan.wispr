// server/brain/executor.ts — Execution engine for LLM plans with grounding, number cross-checks & safety

import { db } from '../db.js';
import { parseNumbers, parseDates, voiceAck, extractCustomerName, type Plan, type PlanStep } from '@zubaan/shared';
import { createProposal, generateReadbackText, normalizeReadbackLang } from '../assistant.js';
import { executeSlipTool, SLIP_TOOLS } from './slipTools.js';
import { answerShopQuestion } from '../shopQueries.js';
import { buildVisual } from './visual.js';
import { rememberPayload, findMemory, memoryVisual, suggestionsFor } from '../memory.js';
import { basicSearch, resolveReferenceSync } from '../search/meaning.js';
import { searchStepResult, resolveStepResult, STEP_RESULTS } from '../search/present.js';

const SHOP_TOOLS = new Set(['customer_balance', 'order_status', 'orders_due', 'earnings', 'at_risk_orders', 'open_disputes']);

export interface PlanExecContext {
  language?: string | null;
  selectedCommitmentId?: number | null;
}

export interface ExecutionResult {
  step: PlanStep;
  success: boolean;
  action_type: 'read' | 'write' | 'nav' | 'ui';
  executed_immediately: boolean;
  result_data?: any;
  spoken_reply?: string;
  proposal?: any;
  memory_hints?: string[];
  number_mismatch?: {
    code_numbers: number[];
    model_number: number;
    notice: string;
  };
  error?: string;
  /** True when the step was not run because an earlier step is a write waiting for "haan". */
  skipped?: boolean;
}

export interface PlanExecutionReport {
  results: ExecutionResult[];
  overall_reply: string;
  proposals_created: number;
  has_clarification: boolean;
  clarification?: { question: string; options: string[] } | null;
}

export function executePlan(
  plan: Plan,
  rawUtterance: string,
  ownerId: number = 1,
  execCtx?: PlanExecContext
): PlanExecutionReport {
  const report: PlanExecutionReport = {
    results: [],
    overall_reply: plan.reply_hint || 'Aadesh poora kiya',
    proposals_created: 0,
    has_clarification: !!plan.needs_clarification,
    clarification: plan.needs_clarification,
  };

  // If clarification requested by LLM, return immediately without executing actions
  if (plan.needs_clarification) {
    report.overall_reply = plan.needs_clarification.question;
    return report;
  }

  // Grounding Step 1: Deterministic number extraction from raw speech
  const parsedCodeNumbers = parseNumbers(rawUtterance);
  const codeNumbers = parsedCodeNumbers.map((n) => n.value);

  // Grounding Step 2: Deterministic date parsing from raw speech
  const parsedDates = parseDates(rawUtterance);

  const planLang = normalizeReadbackLang(execCtx?.language || plan.language);
  const ownerLang: 'hi' | 'en' = planLang === 'en' ? 'en' : 'hi';
  const slipSpoken: string[] = [];

  for (const step of plan.steps) {
    const tool = step.tool.toLowerCase().trim();
    const args = (step.args || {}) as Record<string, any>;

    // ── Multi-step safety: stop at the first write. Anything after it waits for "haan". ──
    if (report.proposals_created > 0) {
      report.results.push({
        step,
        success: false,
        action_type: 'ui',
        executed_immediately: false,
        skipped: true,
        error: 'Skipped: an earlier step is waiting for the owner\'s "haan"',
      });
      continue;
    }

    // ── Writes without an existing proposal flow: open the right screen instead ──
    if (tool === 'dispute_propose' || tool === 'send_to_customer') {
      const resolved = tool === 'send_to_customer' ? resolveOrder(ownerId, args, execCtx) : null;
      report.results.push({
        step,
        success: true,
        action_type: 'nav',
        executed_immediately: true,
        // WhatsApp needs one tap by the owner (browsers block opening it from speech): open the order and POINT at
        // the button; nothing is sent by the app
        result_data: resolved?.kind === 'one'
          ? { client_action: 'open_order', commitment_id: resolved.row.id, customer_name: resolved.row.customer_name, then_point: 'pl-whatsapp' }
          : { client_action: 'navigate', screen: tool === 'dispute_propose' ? 'dispute-twin' : 'promise-ledger' },
        ...(tool === 'send_to_customer' ? { spoken_reply: voiceAck(planLang, resolved?.kind === 'one' ? 'waTapOnce' : 'askName') } : {}),
      });
      if (tool === 'send_to_customer') report.overall_reply = voiceAck(planLang, resolved?.kind === 'one' ? 'waTapOnce' : 'askName');
      continue;
    }

    // ── Additional writes mapped onto existing proposal kinds (confirm flow unchanged) ──
    if (tool === 'order_change_date') {
      const dates = parseDates(rawUtterance);
      const picked = dates.find((d) => d.type === 'delivery' || d.type === 'general') || dates[0];
      if (!picked?.date) {
        report.has_clarification = true;
        report.clarification = { question: voiceAck(planLang, 'notUnderstood'), options: [] };
        report.results.push({ step, success: false, action_type: 'write', executed_immediately: false, error: 'No date found in the spoken words' });
        continue;
      }
      pushProposal(report, step, createProposal(ownerId, 'order.date', { customer_name: args.customer_name, delivery_date: picked.date }, planLang));
      continue;
    }

    if (tool === 'dependency_report_delay') {
      pushProposal(report, step, createProposal(ownerId, 'dep.delay', { dependency_name: String(args.name || 'Part') }, planLang));
      continue;
    }

    if (tool === 'spec_create') {
      pushProposal(report, step, createProposal(ownerId, 'spec.create', {
        customer_name: args.customer_name,
        specification: String(args.details || 'Spec'),
      }, planLang));
      continue;
    }

    if (tool === 'memory_remember') {
      const a = (step.args || {}) as any;
      const p = rememberPayload(a.kind, a.subject, a.value);
      if (!p) { report.results.push({ step, success: false, action_type: 'write', executed_immediately: false, error: 'MEMORY_EMPTY', spoken_reply: voiceAck(planLang, 'memoryEmpty', {}) }); continue; }
      pushProposal(report, step, createProposal(ownerId, 'memory.remember', p, planLang));
      continue;
    }
    if (tool === 'memory_forget') {
      const a = (step.args || {}) as any;
      const m = findMemory(ownerId, a.memory_id, a.subject, a.value);
      if (!m) { const line = voiceAck(planLang, 'memoryNone', {}); report.results.push({ step, success: false, action_type: 'write', executed_immediately: false, error: 'MEMORY_NOT_FOUND', spoken_reply: line }); report.overall_reply = line; continue; }
      pushProposal(report, step, createProposal(ownerId, 'memory.forget', { memory_id: m.id, memory_kind: m.kind, memory_subject: m.subject, memory_value: m.value }, planLang));
      continue;
    }
    if (tool === 'service_add_record') {
      // Amount comes from the deterministic parser, never from the model
      const amount = codeNumbers.length > 0 ? codeNumbers[0] : 0;
      pushProposal(report, step, createProposal(ownerId, 'service.add', {
        customer_name: args.customer_name,
        details: String(args.service_details || 'Service entry'),
        amount,
      }, planLang));
      continue;
    }

    // ── Order references resolved by code (name / ordinal / "selected") ──
    if (tool === 'order_open' || tool === 'nav_row' || tool === 'read_order_lookup' || tool === 'read_order_history') {
      const resolved = resolveOrder(ownerId, tool === 'nav_row' ? { ordinal: args.target } : args, execCtx);
      if (resolved.kind === 'one') {
        report.results.push({
          step,
          success: true,
          action_type: 'nav',
          executed_immediately: true,
          result_data: { client_action: 'open_order', commitment_id: resolved.row.id, customer_name: resolved.row.customer_name },
        });
      } else if (resolved.kind === 'many') {
        report.has_clarification = true;
        report.clarification = {
          question: voiceAck(planLang, 'whichOne', { name: String(args.customer_name || '') }),
          options: resolved.rows.map((r) => r.customer_name),
        };
        report.overall_reply = report.clarification.question;
        report.results.push({ step, success: false, action_type: 'nav', executed_immediately: false, error: 'More than one matching order' });
        break;
      } else {
        report.results.push({
          step,
          success: false,
          action_type: 'nav',
          executed_immediately: false,
          result_data: { client_action: 'not_found', name: String(args.customer_name || args.order_id || '') },
          error: 'No matching order',
        });
      }
      continue;
    }

    // ── Reads answered from the database, spoken from templates ──
    // meaning search: the synchronous executor uses the code-only steps (keyword search, exact/spelling/alias names);
    // the Command Center route runs the embedding search first and hands its result over in STEP_RESULTS
    if (tool === 'search_by_meaning') {
      const a = (step.args || {}) as any;
      const r = (STEP_RESULTS.get(step as object) as any) || { query: String(a.query || ''), mode: 'basic', model: null, hits: basicSearch(ownerId, String(a.query || '')), ms: 0 };
      const out: any = searchStepResult(step, r, planLang, ownerLang);
      report.results.push(out); report.overall_reply = out.spoken_reply;
      continue;
    }
    if (tool === 'resolve_reference') {
      const a = (step.args || {}) as any;
      const out: any = resolveStepResult(step, (STEP_RESULTS.get(step as object) as any) || resolveReferenceSync(ownerId, String(a.name || '')), planLang);
      report.results.push(out); report.overall_reply = out.spoken_reply;
      continue;
    }

    if (tool === 'memory_list') {
      const a = (step.args || {}) as any;
      const visual = memoryVisual(ownerId, a.subject);
      const line = voiceAck(planLang, visual.items.length ? 'memoryShown' : 'memoryNone', { n: visual.items.length });
      report.results.push({ step, success: true, action_type: 'read', executed_immediately: true, result_data: { client_action: 'show_visual', visual, memory: true }, spoken_reply: line });
      report.overall_reply = line;
      continue;
    }

    if (tool === 'show_visual') {
      const a = (step.args || {}) as Record<string, unknown>;
      const visual = buildVisual(ownerId, a.kind, a.topic, a.customer_name, a.other_name);
      const name = ownerLang === 'en' ? visual.title.en : visual.title.hi;
      const line = voiceAck(planLang, visual.items.length ? 'visualShown' : 'visualEmpty', { name, n: visual.items.length });
      report.results.push({ step, success: true, action_type: 'read', executed_immediately: true, result_data: { client_action: 'show_visual', visual }, spoken_reply: line });
      report.overall_reply = line;
      continue;
    }

    if (tool === 'read_risk_list' || tool === 'read_blocked_orders') {
      const n = countAtRisk(ownerId);
      report.results.push({
        step,
        success: true,
        action_type: 'read',
        executed_immediately: true,
        result_data: { client_action: 'navigate', screen: tool === 'read_risk_list' ? 'futuresight' : 'chainmind', at_risk: n },
        spoken_reply: voiceAck(planLang, 'riskCount', { n }),
      });
      report.overall_reply = voiceAck(planLang, 'riskCount', { n });
      continue;
    }

    if (tool === 'read_daily_hisaab' || tool === 'read_due_this_week') {
      const row = db.prepare("SELECT SUM(balance) as bal FROM commitments WHERE owner_id = ? AND status != 'draft'").get(ownerId) as any;
      const bal = Number(row?.bal || 0);
      report.results.push({
        step,
        success: true,
        action_type: 'read',
        executed_immediately: true,
        result_data: { client_action: 'navigate', screen: tool === 'read_daily_hisaab' ? 'daily-hisaab' : 'promise-ledger', to_collect: bal },
        spoken_reply: voiceAck(planLang, 'toCollect', { n: bal }),
      });
      report.overall_reply = voiceAck(planLang, 'toCollect', { n: bal });
      continue;
    }

    if (tool === 'read_latest_customer_clip') {
      report.results.push({
        step,
        success: true,
        action_type: 'read',
        executed_immediately: true,
        // Replay is served by the existing Classic replay path (same DB query, same hash badge)
        result_data: { client_action: 'replay', customer_name: String(args.customer_name || '') },
      });
      continue;
    }

    // ── UI controls executed in the browser (Action Registry ids) ──
    if (
      tool === 'ui_press' || tool === 'ui_scroll' || tool === 'ui_copy_link' || tool === 'ui_open_whatsapp' ||
      tool === 'ui_verify_record' || tool === 'ui_play_voice' || tool === 'session_help' ||
      tool === 'session_stop' || tool === 'session_undo'
    ) {
      report.results.push({
        step,
        success: true,
        action_type: 'ui',
        executed_immediately: true,
        result_data: { client_action: tool, ...args },
      });
      continue;
    }

    // ── 0. BAATCHEET SLIP READ TOOLS (JSON from DB, spoken in owner language) ──
    if (SLIP_TOOLS.has(tool)) {
      const res = executeSlipTool(tool, args, {
        ownerId,
        ownerLang,
        selectedCommitmentId: execCtx?.selectedCommitmentId ?? null,
      });
      if (res) {
        report.results.push({
          step,
          success: true,
          action_type: 'read',
          executed_immediately: true,
          result_data: res.result_data,
          spoken_reply: res.spoken_reply,
        });
        if (res.spoken_reply) slipSpoken.push(res.spoken_reply);
      } else {
        report.results.push({ step, success: false, action_type: 'read', executed_immediately: false, error: `Unsupported slip tool "${tool}"` });
      }
      continue;
    }

    // ── 1. WRITE ACTIONS (Always create proposals, never direct db write) ──
    if (tool === 'order_create') {
      let totalAmount = Number(args.total || args.total_amount || 0);
      let advancePaid = Number(args.advance || args.advance_paid || 0);
      let mismatchNotice: any = undefined;

      // Cross-check with deterministic parser
      if (codeNumbers.length > 0 && !codeNumbers.includes(totalAmount)) {
        mismatchNotice = {
          code_numbers: codeNumbers,
          model_number: totalAmount,
          notice: `Check: Rs ${codeNumbers[0].toLocaleString('en-IN')} (code) vs Rs ${totalAmount.toLocaleString('en-IN')} (model)`,
        };
        // Prefer deterministic code parser
        totalAmount = codeNumbers[0];
        if (codeNumbers.length > 1) {
          advancePaid = codeNumbers[1];
        }
      }

      // Grounding Step 2: Deterministic date parsing from raw speech
      const parsedDates = parseDates(rawUtterance);
      const deliveryParsed = parsedDates.find((d) => d.type === 'delivery' || d.type === 'general');
      const paymentParsed = parsedDates.find((d) => d.type === 'payment');

      const balance = Math.max(0, totalAmount - advancePaid);
      const deliveryDate = deliveryParsed?.date || args.delivery_date || null;
      const paymentDueDate = paymentParsed?.date || args.payment_due_date || null;
      const customerName = resolveCustomerName(args.customer_name, rawUtterance);
      if (!customerName) {
        // no name in the model's plan or in the owner's words: ask, never save a placeholder
        report.has_clarification = true;
        report.clarification = { question: voiceAck(planLang, 'askName'), options: [] };
        report.overall_reply = report.clarification.question;
        report.results.push({ step, success: false, action_type: 'write', executed_immediately: false, error: 'NAME_MISSING: no customer name in the command' });
        continue;
      }
      const item = args.item || 'Samaan';

      const payload = {
        customer_name: customerName,
        total_amount: totalAmount,
        advance_paid: advancePaid,
        balance,
        delivery_date: deliveryDate,
        payment_due_date: paymentDueDate,
        item,
      };

      const proposal = createProposal(ownerId, 'order.new', payload, planLang);
      report.proposals_created++;

      report.results.push({
        step,
        success: true,
        action_type: 'write',
        executed_immediately: false,
        proposal,
        spoken_reply: withMemoryHints(proposal.readback_text, ownerId, (payload as any).customer_name, planLang),
        memory_hints: suggestionsFor(ownerId, String((payload as any).customer_name || ''), memLang(planLang)),
        number_mismatch: mismatchNotice,
      });
      continue;
    }

    if (tool === 'payment_record' || tool === 'order_record_payment') {
      let amount = Number(args.amount || 0);
      let mismatchNotice: any = undefined;

      if (codeNumbers.length > 0 && !codeNumbers.includes(amount)) {
        mismatchNotice = {
          code_numbers: codeNumbers,
          model_number: amount,
          notice: `Check: Rs ${codeNumbers[0].toLocaleString('en-IN')} (code) vs Rs ${amount.toLocaleString('en-IN')} (model)`,
        };
        amount = codeNumbers[0];
      }

      const payName = resolveCustomerName(args.customer_name, rawUtterance);
      if (!payName) {
        // no name in the model's plan or in the owner's words: ask, never save a placeholder
        report.has_clarification = true;
        report.clarification = { question: voiceAck(planLang, 'askName'), options: [] };
        report.overall_reply = report.clarification.question;
        report.results.push({ step, success: false, action_type: 'write', executed_immediately: false, error: 'NAME_MISSING: no customer name in the command' });
        continue;
      }
      const payload = {
        customer_name: payName,
        amount,
      };

      const proposal = createProposal(ownerId, 'order.payment', payload, planLang);
      report.proposals_created++;

      report.results.push({
        step,
        success: true,
        action_type: 'write',
        executed_immediately: false,
        proposal,
        spoken_reply: withMemoryHints(proposal.readback_text, ownerId, (payload as any).customer_name, planLang),
        memory_hints: suggestionsFor(ownerId, String((payload as any).customer_name || ''), memLang(planLang)),
        number_mismatch: mismatchNotice,
      });
      continue;
    }

    if (tool === 'dependency_add') {
      const parsedDates = parseDates(rawUtterance);
      const deliveryParsed = parsedDates.find((d) => d.type === 'delivery' || d.type === 'general');

      const payload = {
        dependency_name: args.name || args.stage || 'Part',
        expected_date: deliveryParsed?.date || args.expected_date || null,
        supplier: args.supplier || null,
        delay_days: args.delay_days ? Number(args.delay_days) : null,
      };

      const proposal = createProposal(ownerId, 'dep.link', payload, planLang);
      report.proposals_created++;

      report.results.push({
        step,
        success: true,
        action_type: 'write',
        executed_immediately: false,
        proposal,
        spoken_reply: proposal.readback_text,
      });
      continue;
    }

    // ── 2. READ ACTIONS (Strictly isolated by owner_id) ──
    if (tool === 'read_business_query' || tool === 'read_balance_summary') {
      const queryType = args.query_type || 'total_receivable';
      const customerName = args.customer_name;

      // The six "Ask your shop" questions: code resolves the name and IST range and computes the
      // answer; the spoken line comes from an i18n template (same as the fast path).
      const shopTool = SHOP_TOOLS.has(queryType) ? queryType : (queryType === 'customer_balance' ? 'customer_balance' : null);
      if (shopTool && (customerName || !['customer_balance', 'order_status'].includes(shopTool))) {
        const answer = answerShopQuestion(ownerId, { tool: shopTool as any, name: customerName, range: args.range }, planLang);
        report.results.push({
          step,
          success: true,
          action_type: 'read',
          executed_immediately: true,
          result_data: { answer },
          spoken_reply: answer.spoken,
        });
        report.overall_reply = answer.spoken;
        continue;
      }

      if (customerName) {
        // Query specific customer balance
        const row = db
          .prepare(`
            SELECT customer_name, SUM(balance) as total_bal, COUNT(*) as count
            FROM commitments
            WHERE owner_id = ? AND customer_name LIKE ? AND status != 'delivered' AND status != 'draft'
          `)
          .get(ownerId, `%${customerName}%`) as any;

        const bal = row?.total_bal || 0;
        const spoken = bal > 0
          ? `${row.customer_name || customerName} ka kul ${bal.toLocaleString('en-IN')} rupaye baaki hai.`
          : `${customerName} ka koi baaki hisaab nahi hai.`;

        report.results.push({
          step,
          success: true,
          action_type: 'read',
          executed_immediately: true,
          result_data: { balance: bal, customer: customerName },
          spoken_reply: spoken,
        });
        report.overall_reply = spoken;
      } else {
        // Query total business receivable
        const row = db
          .prepare(`
            SELECT SUM(balance) as total_bal, COUNT(*) as count
            FROM commitments
            WHERE owner_id = ? AND status != 'draft'
          `)
          .get(ownerId) as any;

        const total = row?.total_bal || 0;
        const spoken = `Kul baaki hisaab ${total.toLocaleString('en-IN')} rupaye hai.`;

        report.results.push({
          step,
          success: true,
          action_type: 'read',
          executed_immediately: true,
          result_data: { total_receivable: total },
          spoken_reply: spoken,
        });
        report.overall_reply = spoken;
      }
      continue;
    }

    // ── 3. NAVIGATION & UI ACTIONS ──
    if (
      tool === 'nav_screen' ||
      tool === 'nav_open' ||
      tool === 'nav_row' ||
      tool === 'order_open' ||
      tool === 'nav_back' ||
      tool === 'nav_home' ||
      tool === 'settings_change_brain_mode' ||
      tool === 'settings_change_language' ||
      tool === 'ui_search'
    ) {
      report.results.push({
        step,
        success: true,
        action_type: tool.startsWith('nav') ? 'nav' : 'ui',
        executed_immediately: true,
        result_data: args,
      });
      continue;
    }

    // Unknown tool fallback
    report.results.push({
      step,
      success: false,
      action_type: 'ui',
      executed_immediately: false,
      error: `Unsupported tool "${tool}" in executor`,
    });
  }

  // Slip tools compose the spoken answer from DB JSON only
  if (slipSpoken.length && report.proposals_created === 0) {
    report.overall_reply = slipSpoken.join(' ').replace(/\s+/g, ' ').trim();
  }

  return report;
}

const memLang = (l?: string | null): 'hi' | 'en' => (l === 'en' ? 'en' : 'hi');
/** Memory only SUGGESTS: its lines are said before the read-back; the stored readback_text and payload stay as they are. */
function withMemoryHints(readback: string, ownerId: number, name: unknown, lang?: string | null): string {
  const hints = suggestionsFor(ownerId, String(name || ''), memLang(lang));
  return hints.length ? hints.join(' ') + ' ' + readback : readback;
}

function pushProposal(report: PlanExecutionReport, step: PlanStep, proposal: ReturnType<typeof createProposal>) {
  report.proposals_created++;
  report.results.push({
    step,
    success: true,
    action_type: 'write',
    executed_immediately: false,
    proposal,
    spoken_reply: proposal.readback_text,
  });
}

type OrderRow = { id: number; customer_name: string };
type ResolvedOrder = { kind: 'one'; row: OrderRow } | { kind: 'many'; rows: OrderRow[] } | { kind: 'none' };

const ORDINAL_INDEX: Record<string, number> = {
  first: 0, pehla: 0, pahla: 0, '1': 0, latest: 0, naya: 0,
  second: 1, doosra: 1, dusra: 1, '2': 1,
  third: 2, teesra: 2, tisra: 2, '3': 2,
  last: -1, aakhri: -1, purana: -1,
};

const PRONOUNS = /^(selected|this|that|yeh|ye|is|isko|iska|uska|usko|woh|wo|current)\b/i;

/** Resolve an order reference in code: id, "selected"/pronoun, ordinal or customer name. */
export function resolveOrder(
  ownerId: number,
  args: Record<string, any>,
  execCtx?: PlanExecContext
): ResolvedOrder {
  const all = db
    .prepare("SELECT id, customer_name FROM commitments WHERE owner_id = ? AND status != 'draft' ORDER BY id DESC")
    .all(ownerId) as OrderRow[];
  if (all.length === 0) return { kind: 'none' };

  const id = Number(args.order_id);
  if (Number.isFinite(id) && id > 0) {
    const row = all.find((r) => r.id === id);
    return row ? { kind: 'one', row } : { kind: 'none' };
  }

  const name = String(args.customer_name || args.order_ref || '').trim();
  const ordinal = String(args.ordinal || args.target || '').trim().toLowerCase();

  if ((!name || PRONOUNS.test(name)) && !ordinal && execCtx?.selectedCommitmentId) {
    const row = all.find((r) => r.id === execCtx.selectedCommitmentId);
    if (row) return { kind: 'one', row };
  }

  if (ordinal && !name) {
    const idx = ORDINAL_INDEX[ordinal.split(/\s+/)[0]];
    if (idx !== undefined) {
      const row = idx < 0 ? all[all.length - 1] : all[idx];
      return row ? { kind: 'one', row } : { kind: 'none' };
    }
  }

  if (!name) return { kind: 'none' };
  // Match on the name without honorifics ("Ravi ji" -> "ravi")
  const key = name.toLowerCase().replace(/\b(ji|sir|madam|bhai|didi|saab|sahab)\b/g, '').trim();
  if (!key) return { kind: 'none' };
  const matches = all.filter((r) => (r.customer_name || '').toLowerCase().includes(key));
  // Several orders of the same customer are one person: open the newest
  const distinctNames = new Set(matches.map((m) => m.customer_name.toLowerCase().trim()));
  if (matches.length === 0) return { kind: 'none' };
  if (distinctNames.size === 1) return { kind: 'one', row: matches[0] };
  const seen = new Set<string>();
  const rows = matches.filter((m) => {
    const k = m.customer_name.toLowerCase().trim();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { kind: 'many', rows: rows.slice(0, 4) };
}

/** Orders that may be late because a linked part is delayed (same rule as /api/risk). */
function countAtRisk(ownerId: number): number {
  try {
    const row = db.prepare(`
      SELECT COUNT(DISTINCT dl.commitment_id) as n
      FROM dependency_links dl
      JOIN dependencies d ON dl.dependency_id = d.id
      JOIN commitments c ON dl.commitment_id = c.id
      WHERE d.status = 'delayed' AND c.status != 'delivered' AND c.owner_id = ?
    `).get(ownerId) as any;
    return Number(row?.n || 0);
  } catch {
    return 0;
  }
}

// The customer name for a write: the model's name, unless it is empty or a placeholder ("Grahak"), or the code
// parser found the fuller name in the owner's own words ("Joshi" vs "Meena Joshi"). null = ask the owner; a
// placeholder is never saved.
const PLACEHOLDER_NAME = /^(grahak|graahak|customer|unknown|none|n\/a|ग्राहक|-)?$/i;
export function resolveCustomerName(modelName: unknown, rawUtterance: string): string | null {
  const model = String(modelName ?? '').trim();
  const code = extractCustomerName(rawUtterance);
  if (!PLACEHOLDER_NAME.test(model)) {
    if (code && code.length > model.length && code.toLowerCase().includes(model.toLowerCase().replace(/\s+ji$/, ''))) return code;
    return model;
  }
  return code && !PLACEHOLDER_NAME.test(code) ? code : null;
}
