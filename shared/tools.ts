// shared/tools.ts — Single source of truth for tools generated from Action Registry & Modules

import { z } from 'zod';
import { MODULE_REGISTRY } from './modules.js';
import { getAllGlobalActions } from './globalActions.js';
import { SCREEN_ACTIONS } from './screenActions.js';
import { getPressableActions } from './uiPress.js';

export type ToolKind = 'navigate' | 'ui' | 'read' | 'write' | 'session';

export interface ToolDefinition {
  name: string;
  description: string;
  kind: ToolKind;
  consequential: boolean;
  parameters: {
    type: 'object';
    properties: Record<string, { type: string; description: string; enum?: string[] }>;
    required?: string[];
  };
  actionId?: string;
}

/**
 * Built-in domain tools for Zubaan AI Brain
 */
export const CORE_TOOLS: ToolDefinition[] = [
  // ─── NAVIGATE ───
  {
    name: 'nav_open',
    description: 'Navigate to any module screen (e.g. promise-ledger, chainmind, futuresight, visual-promise, dispute-twin, service-dna, daily-hisaab, settings, checklist, home).',
    kind: 'navigate',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        target: {
          type: 'string',
          description: 'Module id to navigate to',
          // Derived from MODULE_REGISTRY so new modules are reachable automatically
          enum: MODULE_REGISTRY.map((m) => m.id),
        },
      },
      required: ['target'],
    },
    actionId: 'global.home',
  },
  {
    name: 'nav_back',
    description: 'Go back to the previous screen or ledger (wapas jao / peeche jao).',
    kind: 'navigate',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'global.back',
  },
  {
    name: 'nav_screen',
    description: 'Navigate to any module screen or feature (promises, futuresight, kiski-jeb, dependencies, settings, checklist, home).',
    kind: 'navigate',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        screen: {
          type: 'string',
          description: 'Screen or module name',
        },
      },
      required: ['screen'],
    },
    actionId: 'global.home',
  },
  {
    name: 'nav_row',
    description: 'Open a row or detail view by ordinal ("first", "second", "last") or id.',
    kind: 'navigate',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'Ordinal or row index' },
      },
      required: ['target'],
    },
    actionId: 'promise-ledger.open-row',
  },
  {
    name: 'nav_home',
    description: 'Navigate to the main home screen.',
    kind: 'navigate',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'global.home',
  },
  {
    name: 'payment_record',
    description: 'Record a payment received from a customer.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name' },
        amount: { type: 'number', description: 'Payment amount received' },
      },
      required: ['customer_name', 'amount'],
    },
    actionId: 'promise-ledger.payment',
  },
  {
    name: 'read_business_query',
    description: 'Answer a shop question from the records. query_type: customer_balance (needs customer_name), order_status (needs customer_name), orders_due (range today|tomorrow|this_week), earnings (money collected; range today|this_week|this_month|all), at_risk_orders, open_disputes, total_receivable.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        query_type: { type: 'string', description: 'Metric or query type' },
        customer_name: { type: 'string', description: 'Customer name as spoken, for customer_balance and order_status' },
        range: { type: 'string', description: 'today | tomorrow | this_week | this_month | all' },
      },
      required: ['query_type'],
    },
    actionId: 'daily-hisaab.view',
  },
  {
    name: 'ui_search',
    description: 'Search across screens, rows, and records.',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search term or query' },
      },
      required: ['query'],
    },
    actionId: 'promise-ledger.filter',
  },
  {
    name: 'order_open',
    description: 'Open the plain-language detail screen of a specific customer commitment/order by customer name, order id, or ordinal (pehla / latest).',
    kind: 'navigate',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name (e.g. "Amit ji", "Sharma ji")' },
        order_id: { type: 'string', description: 'Order ID if known' },
        ordinal: { type: 'string', description: 'Ordinal like "pehla", "last", "latest"' },
      },
    },
    actionId: 'promise-ledger.open-row',
  },

  // ─── WRITE (Always consequential proposals) ───
  {
    name: 'order_create',
    description: 'Create a new order commitment with customer name, total amount, advance paid, and optional delivery/payment due date.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Name of the customer' },
        total_amount: { type: 'string', description: 'Total price in digits (e.g. 3000)' },
        advance_paid: { type: 'string', description: 'Advance payment received in digits (e.g. 1000)' },
        balance: { type: 'string', description: 'Remaining balance in digits (e.g. 2000)' },
        delivery_date_phrase: { type: 'string', description: 'Spoken delivery date phrase (e.g. "4 din baad", "Friday tak")' },
        payment_due_date_phrase: { type: 'string', description: 'Spoken payment due date phrase' },
        item: { type: 'string', description: 'Item name or description (e.g. "kurta", "suit")' },
      },
      required: ['customer_name', 'total_amount'],
    },
    actionId: 'promise-ledger.new-order',
  },
  {
    name: 'order_record_payment',
    description: 'Record an additional payment received from a customer against an existing order balance.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Name of the customer' },
        amount: { type: 'string', description: 'Payment amount received in digits (e.g. 500)' },
      },
      required: ['customer_name', 'amount'],
    },
    actionId: 'promise-ledger.payment',
  },
  {
    name: 'order_change_date',
    description: 'Change the promised delivery date or payment due date for a customer order.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Name of the customer' },
        date_phrase: { type: 'string', description: 'New date phrase spoken by owner' },
        date_kind: { type: 'string', description: 'Type of date: "delivery" or "payment"', enum: ['delivery', 'payment'] },
      },
      required: ['customer_name', 'date_phrase'],
    },
    actionId: 'promise-ledger.date-change',
  },
  {
    name: 'dependency_add',
    description: 'Link a needed part or supplier dependency to track risk in ChainMind.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Name of the part or dependency (e.g. "brake pad", "zipper")' },
        expected_date_phrase: { type: 'string', description: 'Expected arrival date phrase' },
        supplier: { type: 'string', description: 'Supplier name if mentioned' },
      },
      required: ['name'],
    },
    actionId: 'chainmind.link-dep',
  },
  {
    name: 'dependency_report_delay',
    description: 'Report a supplier delay or missing part to calculate anumaan (risk) in FutureSight.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Part or item that is delayed' },
        reason: { type: 'string', description: 'Reason for delay' },
      },
      required: ['name'],
    },
    actionId: 'chainmind.report-delay',
  },
  {
    name: 'spec_create',
    description: 'Create a VisualPromise spec for agreed colors, cuts, and finishes.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name' },
        details: { type: 'string', description: 'Spec details (color, finish, collar, etc.)' },
      },
      required: ['customer_name', 'details'],
    },
    actionId: 'visual-promise.share',
  },
  {
    name: 'dispute_propose',
    description: 'Propose a resolution for a customer dispute in DisputeTwin.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name' },
        resolution: { type: 'string', description: 'Proposed resolution details' },
      },
      required: ['customer_name', 'resolution'],
    },
    actionId: 'dispute-twin.select-case',
  },
  {
    name: 'service_add_record',
    description: 'Add a vehicle or machine repair record to ServiceDNA.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer or asset owner name' },
        service_details: { type: 'string', description: 'Repairs or service performed' },
        amount: { type: 'string', description: 'Service cost in digits' },
      },
      required: ['customer_name', 'service_details'],
    },
    actionId: 'service-dna.search',
  },
  {
    name: 'send_to_customer',
    description: 'Get the customer link ready to send on WhatsApp: opens the order and points at the WhatsApp button. The owner taps it once; the app never sends by itself.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name to send link to' },
        channel: { type: 'string', description: 'Channel (whatsapp or sms)', enum: ['whatsapp', 'sms'] },
      },
      required: ['customer_name'],
    },
    actionId: 'promise-ledger.send-link',
  },

  // ─── READ (Business queries answered from DB by code) ───
  {
    name: 'read_order_lookup',
    description: 'Look up an order and its current status, total, advance, balance, and dates.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name' },
      },
    },
    actionId: 'promise-ledger.history',
  },
  {
    name: 'read_balance_summary',
    description: 'Query total pending balance, receivables, or amount to collect.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name if querying a specific customer' },
      },
    },
    actionId: 'daily-hisaab.view',
  },
  {
    name: 'read_due_this_week',
    description: 'Query orders or payments that are due this week or today.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'promise-ledger.filter',
  },
  {
    name: 'search_by_meaning',
    description: 'Find orders by meaning when the owner describes them loosely ("the blue kurta one", "Sharmaji ka silk wala"). Returns up to 5 orders marked strong or possible. It only finds; it never changes anything.',
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: { query: { type: 'string', description: 'The owner\'s words describing the order or customer.' } }, required: ['query'] },
  },
  {
    name: 'resolve_reference',
    description: 'Turn a spoken customer name into one customer (exact, transliteration, spelling, the owner\'s nicknames, then meaning). If two are close it returns candidates: then ask the owner which one. It only finds.',
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: { name: { type: 'string', description: 'The name as the owner said it.' } }, required: ['name'] },
  },
  {
    name: 'memory_list',
    description: 'Say what Zubaan remembers about the shop or one customer (nicknames, usual items, habits, notes). It only reads.',
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: { subject: { type: 'string', description: 'A customer name, or empty for everything.' } } },
  },
  {
    name: 'memory_remember',
    description: 'The owner asks to remember something ("yaad rakho Sharma ji ko slim collar pasand hai"). Only PROPOSES: it is read back and saved after the owner says yes. kind customer_alias|usual_item|habit|preference|note. Never put amounts or dates here.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['customer_alias', 'usual_item', 'habit', 'preference', 'note'], description: 'What sort of memory.' },
        subject: { type: 'string', description: 'Who or what it is about (a customer name, or "shop").' },
        value: { type: 'string', description: 'What to remember, in the owner\'s words.' },
      },
      required: ['subject', 'value'],
    },
  },
  {
    name: 'memory_forget',
    description: 'The owner asks to forget a memory ("Gupta ji wali baat bhool jao"). Only PROPOSES: removed after the owner says yes.',
    kind: 'write',
    consequential: true,
    parameters: {
      type: 'object',
      properties: {
        subject: { type: 'string', description: 'Who or what the memory is about.' },
        value: { type: 'string', description: 'Words from the memory, if the owner said them.' },
      },
      required: ['subject'],
    },
  },
  {
    name: 'show_visual',
    description: 'Draw a small chart or card in the Command Center from the database: kind bar|timeline|list|card|compare, topic balances|due_dates|risk|parts|customer. Use customer_name for a card, and customer_name plus other_name for compare. Every number and date is filled in by code.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['bar', 'timeline', 'list', 'card', 'compare'], description: 'How to draw it.' },
        topic: { type: 'string', enum: ['balances', 'due_dates', 'risk', 'parts', 'customer'], description: 'What to show.' },
        customer_name: { type: 'string', description: 'A customer name (card, compare).' },
        other_name: { type: 'string', description: 'The second customer (compare).' },
      },
      required: ['topic'],
    },
  },
  {
    name: 'read_risk_list',
    description: 'Get list of orders at risk of delay (anumaan) from FutureSight.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'futuresight.notify',
  },
  {
    name: 'read_blocked_orders',
    description: 'Query orders that are blocked by missing or delayed parts in ChainMind.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'chainmind.report-delay',
  },
  {
    name: 'read_daily_hisaab',
    description: 'Query today\'s financial ledger (advances collected, outstanding baaqi, total business booked).',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Date to query hisaab for' },
      },
    },
    actionId: 'daily-hisaab.view',
  },
  {
    name: 'read_latest_customer_clip',
    description: 'Query and play the recorded voice consent clip of a customer (e.g. "Sharma ji ne kya bola tha").',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name' },
      },
      required: ['customer_name'],
    },
    actionId: 'promise-ledger.replay',
  },
  {
    name: 'read_order_history',
    description: 'Fetch the audit timeline of events and hash chain versions for an order.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name' },
      },
    },
    actionId: 'promise-ledger.history',
  },

  // ─── UI CONTROLS ───
  {
    name: 'ui_scroll',
    description: 'Scroll the active view up, down, or to the top.',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        direction: { type: 'string', description: 'Scroll direction', enum: ['up', 'down', 'top'] },
      },
      required: ['direction'],
    },
    actionId: 'global.scroll-down',
  },
  {
    name: 'ui_copy_link',
    description: 'Copy the customer guest link for the current order to clipboard.',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'promise-ledger.copy-link',
  },
  {
    name: 'ui_open_whatsapp',
    description: 'Open WhatsApp with the customer link prefilled.',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        customer_name: { type: 'string', description: 'Customer name' },
      },
    },
    actionId: 'promise-ledger.whatsapp',
  },
  {
    name: 'ui_verify_record',
    description: 'Run cryptographic hash verification on the selected commitment.',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'promise-ledger.verify',
  },
  {
    name: 'ui_play_voice',
    description: 'Play the customer recorded consent voice audio clip.',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'promise-ledger.play-voice',
  },
  {
    name: 'settings_change_brain_mode',
    description: 'Change the controller brain mode (ai, classic, auto).',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', description: 'Target brain mode', enum: ['ai', 'classic', 'auto'] },
      },
      required: ['mode'],
    },
    actionId: 'settings.brain-mode',
  },
  {
    name: 'settings_change_language',
    description: 'Change active language of Zubaan (e.g. hi-IN, kn-IN, mr-IN, en-IN).',
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        language: { type: 'string', description: 'Language code or locale' },
      },
      required: ['language'],
    },
    actionId: 'global.lang',
  },

  // ─── SESSION ───
  {
    name: 'session_stop',
    description: 'End the current voice session (band karo).',
    kind: 'session',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        reason: { type: 'string', description: 'Optional reason for stopping' },
      },
    },
    actionId: 'global.stop',
  },
  {
    name: 'session_help',
    description: 'Show suggestions and help for what the user can say.',
    kind: 'session',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'global.help',
  },
  {
    name: 'session_undo',
    description: 'Undo the last proposal or navigation action.',
    kind: 'session',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {},
    },
    actionId: 'global.undo',
  },

  // ─── BAATCHEET SLIP READ TOOLS ───
  {
    name: 'get_slip',
    description: 'Get the Baatcheet slip for an order: every owner statement and customer reply with timestamps. order_ref may be a name, id, or "selected"/"uska"/"isme".',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        order_ref: { type: 'string', description: 'Customer name, order id, or pronoun/selected reference' },
      },
    },
  },
  {
    name: 'get_slip_summary',
    description: 'Spoken summary of what happened in an order\'s slip ("is slip mein kya hua").',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        order_ref: { type: 'string', description: 'Customer name, order id, or pronoun/selected reference' },
      },
    },
  },
  {
    name: 'latest_customer_reply',
    description: 'Read the latest customer reply on an order\'s slip ("customer ne kya jawab diya").',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        order_ref: { type: 'string', description: 'Customer name, order id, or pronoun/selected reference' },
      },
    },
  },
  {
    name: 'list_slips',
    description: 'List all Baatcheet slips (one per order) with last message.',
    kind: 'read',
    consequential: false,
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'search_slips',
    description: 'Search slips across Hindi, English and original text plus customer name and item ("Sharma ji ne kya kaha tha").',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search words' },
      },
      required: ['query'],
    },
  },
  {
    name: 'open_slip',
    description: 'Open the Baatcheet slip screen for an order by customer name or reference.',
    kind: 'read',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        order_ref: { type: 'string', description: 'Customer name, order id, or pronoun/selected reference' },
      },
    },
  },
];

/**
 * ui_press: press any safe on-screen control by its Action Registry id.
 * The enum is generated from the registry (see uiPress.ts), so every new
 * non-consequential control becomes voice-reachable through the AI brain.
 */
export function buildUiPressTool(): ToolDefinition {
  const actions = getPressableActions();
  return {
    name: 'ui_press',
    description:
      'Press an on-screen control that only shows, opens, filters or plays something (never saves). ' +
      'Controls: ' + actions.map((a) => `${a.id} = ${a.labels.en}`).join('; '),
    kind: 'ui',
    consequential: false,
    parameters: {
      type: 'object',
      properties: {
        control: { type: 'string', description: 'Action Registry id of the control', enum: actions.map((a) => a.id) },
      },
      required: ['control'],
    },
  };
}

/**
 * Generate full tool registry derived from Action Registry and Module Registry.
 */
export class ToolRegistry {
  private tools = new Map<string, ToolDefinition>();

  constructor() {
    this.registerMany(CORE_TOOLS);
    this.register(buildUiPressTool());
  }

  register(tool: ToolDefinition): void {
    this.tools.set(tool.name, tool);
  }

  registerMany(tools: ToolDefinition[]): void {
    for (const t of tools) this.tools.set(t.name, t);
  }

  get(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  getAll(): ToolDefinition[] {
    return Array.from(this.tools.values());
  }

  /**
   * Filter relevant tools for a context pack to keep token count minimal (Section 5)
   */
  getFiltered(currentScreen: string, transcriptWords: string[]): ToolDefinition[] {
    const relevant = new Map<string, ToolDefinition>();

    // Always include global navigation and session tools
    for (const t of this.tools.values()) {
      if (t.kind === 'session' || t.name === 'nav_open' || t.name === 'nav_back') {
        relevant.set(t.name, t);
      }
    }

    // Include tools for current screen
    for (const t of this.tools.values()) {
      if (t.actionId?.startsWith(currentScreen)) {
        relevant.set(t.name, t);
      }
    }

    // Always include primary write tools (orders, payments, dependencies)
    const alwaysWrite = ['order_create', 'order_record_payment', 'order_open', 'dependency_add', 'read_balance_summary', 'read_daily_hisaab',
      'get_slip', 'get_slip_summary', 'latest_customer_reply', 'list_slips', 'search_slips', 'open_slip'];
    for (const name of alwaysWrite) {
      const t = this.tools.get(name);
      if (t) relevant.set(name, t);
    }

    // Fuzzy match against transcript words
    const lowerWords = transcriptWords.map((w) => w.toLowerCase());
    for (const t of this.tools.values()) {
      const descLower = (t.name + ' ' + t.description).toLowerCase();
      for (const w of lowerWords) {
        if (w.length > 2 && descLower.includes(w)) {
          relevant.set(t.name, t);
          break;
        }
      }
    }

    return Array.from(relevant.values());
  }
}

export const toolRegistry = new ToolRegistry();
