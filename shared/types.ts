export type BnplProvider = 'Atome' | 'Grab PayLater' | 'SPayLater' | 'Other';
export type BnplFrequency = 'monthly' | 'biweekly';
export type BnplStatus = 'active' | 'completed' | 'cancelled';
export type CardBillStatus = 'unpaid' | 'paid_minimum' | 'paid_full';
export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface UserProfile {
  monthlyIncome: number | null;
  paydayDay: number | null; // 1-31
  bnplMonthlyCap: number | null;
  createdAt: string;
}

export interface BnplPlan {
  id: string;
  provider: BnplProvider;
  merchant: string;
  totalAmount: number;
  instalmentAmount: number;
  instalmentsTotal: number;
  instalmentsPaid: number;
  frequency: BnplFrequency;
  nextDueDate: string; // YYYY-MM-DD
  status: BnplStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface CardBill {
  id: string;
  cardName: string;
  issuer: string;
  last4: string; // exactly 4 digits
  statementMonth: string; // YYYY-MM
  statementBalance: number;
  minimumPayment: number;
  dueDate: string; // YYYY-MM-DD
  creditLimit: number | null;
  aprPercent: number | null;
  amountPaid: number;
  status: CardBillStatus;
  createdAt: string;
  updatedAt: string;
}

export interface FinancialSnapshot {
  profile: UserProfile;
  plans: BnplPlan[];
  bills: CardBill[];
  today: string; // YYYY-MM-DD in Asia/Singapore
}

export interface ExtractedBnplPlan {
  provider: BnplProvider | null;
  merchant: string | null;
  totalAmount: number | null;
  instalmentAmount: number | null;
  instalmentsTotal: number | null;
  instalmentsPaid: number | null;
  frequency: BnplFrequency | null;
  nextDueDate: string | null; // YYYY-MM-DD
  confidence: ConfidenceLevel;
}

export interface ExtractedCardStatement {
  cardName: string | null;
  issuer: string | null;
  last4: string | null;
  statementMonth: string | null; // YYYY-MM
  statementBalance: number | null;
  minimumPayment: number | null;
  dueDate: string | null; // YYYY-MM-DD
  creditLimit: number | null;
  confidence: ConfidenceLevel;
}

export interface CheckoutPaymentOption {
  label: string;
  instalments: number | null;
  fee: number | null;
}

export interface ExtractedCheckoutPage {
  merchant: string | null;
  itemSummary: string | null;
  price: number | null;
  currency: string | null;
  paymentOptions: CheckoutPaymentOption[];
  confidence: ConfidenceLevel;
}

export type ExtractionKind =
  | 'bnpl_statement'
  | 'credit_card_statement'
  | 'checkout_page'
  | 'unknown';

export interface ExtractionResult {
  kind: ExtractionKind;
  bnplPlans?: ExtractedBnplPlan[];
  cardStatement?: ExtractedCardStatement | null;
  checkoutPage?: ExtractedCheckoutPage | null;
  warnings: string[];
}

export interface GuardianToolExecution {
  tool: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
}

export interface GuardianAskResponse {
  answer: string;
  toolResults: GuardianToolExecution[];
}
