export interface LabeledPrice {
  label: string;
  amount: number;
}

export interface CreateStarsInvoiceLinkOptions {
  title: string;
  description: string;
  payload: string;
  starsPrice: number;
  photoUrl?: string | undefined;
  photoSize?: number | undefined;
  photoWidth?: number | undefined;
  photoHeight?: number | undefined;
  needName?: boolean | undefined;
  needPhoneNumber?: boolean | undefined;
  needEmail?: boolean | undefined;
  needShippingAddress?: boolean | undefined;
  sendPhoneNumberToProvider?: boolean | undefined;
  sendEmailToProvider?: boolean | undefined;
  isFlexible?: boolean | undefined;
}

export interface TelegramSuccessfulPayment {
  currency: string;
  total_amount: number;
  invoice_payload: string;
  subscription_expiration_date?: number | undefined;
  is_recurring?: boolean | undefined;
  is_first_recurring?: boolean | undefined;
  shipping_option_id?: string | undefined;
  order_info?: unknown;
  telegram_payment_charge_id: string;
  provider_payment_charge_id: string;
}

export interface TelegramPreCheckoutQuery {
  id: string;
  from: {
    id: number;
    is_bot: boolean;
    first_name: string;
    last_name?: string | undefined;
    username?: string | undefined;
    language_code?: string | undefined;
  };
  currency: string;
  total_amount: number;
  invoice_payload: string;
  shipping_option_id?: string | undefined;
  order_info?: unknown;
}

/** Remembers credited payments. Use shared, durable storage and make `claim` atomic. */
export interface PaymentLedger {
  /** Resolves to true only for the first call with this charge id. */
  claim(chargeId: string): Promise<boolean>;
  /** Undoes `claim` after `onSuccessfulPayment` failed, so that a redelivery can try again. */
  release(chargeId: string): Promise<void>;
}

export interface PaymentHandlerOptions {
  /** Without it a redelivered update runs `onSuccessfulPayment` again. */
  paymentLedger?: PaymentLedger | undefined;
  autoApprovePreCheckout?: boolean | undefined;
  onPreCheckout?:
    | ((query: TelegramPreCheckoutQuery) => Promise<boolean | { ok: boolean; errorMessage?: string | undefined }>)
    | undefined;
  onSuccessfulPayment?:
    | ((payment: TelegramSuccessfulPayment, fromId?: number | undefined) => Promise<void>)
    | undefined;
  onSubscriptionUpdate?:
    | ((subscription: import('../types/telegram.js').BotSubscriptionUpdated) => Promise<void>)
    | undefined;
}

export interface StarSubscriptionOptions {
  chatId: number | string;
  subscriptionPeriodSeconds?: number;
  subscriptionPriceStars: number;
  name?: string;
}

export interface SendSignedGiftOptions {
  userId?: number;
  chatId?: number | string;
  giftId: string;
  text?: string;
  textParseMode?: string;
  payForUpgrade?: boolean;
}
