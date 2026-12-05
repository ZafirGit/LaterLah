import { Type, type Schema } from '@google/genai';

export const EXTRACTION_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    kind: {
      type: Type.STRING,
      enum: ['bnpl_statement', 'credit_card_statement', 'checkout_page', 'unknown'],
      description: 'The type of financial screenshot shown.',
    },
    bnplPlans: {
      type: Type.ARRAY,
      nullable: true,
      description: 'Extracted Buy Now Pay Later instalment plans when kind is bnpl_statement.',
      items: {
        type: Type.OBJECT,
        properties: {
          provider: {
            type: Type.STRING,
            enum: ['Atome', 'Grab PayLater', 'SPayLater', 'Other'],
            nullable: true,
          },
          merchant: { type: Type.STRING, nullable: true },
          totalAmount: { type: Type.NUMBER, nullable: true },
          instalmentAmount: { type: Type.NUMBER, nullable: true },
          instalmentsTotal: { type: Type.INTEGER, nullable: true },
          instalmentsPaid: { type: Type.INTEGER, nullable: true },
          frequency: {
            type: Type.STRING,
            enum: ['monthly', 'biweekly'],
            nullable: true,
          },
          nextDueDate: {
            type: Type.STRING,
            nullable: true,
            description: 'Next payment due date in YYYY-MM-DD format.',
          },
          confidence: {
            type: Type.STRING,
            enum: ['high', 'medium', 'low'],
          },
        },
        required: ['confidence'],
      },
    },
    cardStatement: {
      type: Type.OBJECT,
      nullable: true,
      description: 'Extracted credit card statement summary when kind is credit_card_statement.',
      properties: {
        cardName: { type: Type.STRING, nullable: true },
        issuer: { type: Type.STRING, nullable: true },
        last4: {
          type: Type.STRING,
          nullable: true,
          description: 'Exactly the last 4 digits of the card ONLY. Never return more than 4 digits.',
        },
        statementMonth: {
          type: Type.STRING,
          nullable: true,
          description: 'Statement month in YYYY-MM format.',
        },
        statementBalance: { type: Type.NUMBER, nullable: true },
        minimumPayment: { type: Type.NUMBER, nullable: true },
        dueDate: {
          type: Type.STRING,
          nullable: true,
          description: 'Payment due date in YYYY-MM-DD format.',
        },
        creditLimit: { type: Type.NUMBER, nullable: true },
        confidence: {
          type: Type.STRING,
          enum: ['high', 'medium', 'low'],
        },
      },
      required: ['confidence'],
    },
    checkoutPage: {
      type: Type.OBJECT,
      nullable: true,
      description: 'Extracted shopping checkout details when kind is checkout_page.',
      properties: {
        merchant: { type: Type.STRING, nullable: true },
        itemSummary: { type: Type.STRING, nullable: true },
        price: { type: Type.NUMBER, nullable: true },
        currency: { type: Type.STRING, nullable: true },
        paymentOptions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              label: { type: Type.STRING },
              instalments: { type: Type.INTEGER, nullable: true },
              fee: { type: Type.NUMBER, nullable: true },
            },
            required: ['label'],
          },
        },
        confidence: {
          type: Type.STRING,
          enum: ['high', 'medium', 'low'],
        },
      },
      required: ['paymentOptions', 'confidence'],
    },
    warnings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Any ambiguities, missing values, or cropped text the user should double-check.',
    },
  },
  required: ['kind', 'warnings'],
};
