import "server-only";
import type { ApiEnvelope } from "@/services/http/envelope";
import { serverHttp } from "@/services/http/server";
import { AppError } from "@/shared/lib/errors";
import { fail, ok, type Result } from "@/shared/lib/result";
import { isHttpsUrl } from "@/shared/lib/paymentWindow";
import type {
  WalletData,
  WalletTransaction,
  WalletTransactionStatus,
  WalletTopUpPayment,
  WalletTransactionType,
  WithdrawParams,
} from "./model";

export interface WalletApi {
  getWallet(): Promise<WalletData>;
  topUp(amount: number): Promise<Result<WalletTopUpPayment>>;
  /** Creates a pending withdrawal request and returns its transaction. */
  withdraw(params: WithdrawParams): Promise<Result<WalletTransaction>>;
}

interface WalletTransactionDto {
  id: number;
  value: number;
  type: WalletTransactionType;
  account_id: number | null;
  status: WalletTransactionStatus;
  created_at: string;
}

interface WalletResponseDto {
  transactions: WalletTransactionDto[];
  balance: number;
  withdrawable_balance: number;
  non_withdrawable_balance: number;
}

/** Map the current GET /wallet response into the UI model. */
export function mapWalletResponse(value: unknown): WalletData {
  const { data } = value as ApiEnvelope<WalletResponseDto>;

  return {
    summary: {
      total: data.balance,
      withdrawable: data.withdrawable_balance,
      nonWithdrawable: data.non_withdrawable_balance,
    },
    transactions: data.transactions.map(toWalletTransaction),
  };
}

function toWalletTransaction(
  transaction: WalletTransactionDto,
): WalletTransaction {
  return {
    id: String(transaction.id),
    type: transaction.type,
    status: transaction.status,
    amount: transaction.value,
    accountId:
      transaction.account_id === null ? null : String(transaction.account_id),
    // The API has no reference field; use the transaction ID for now.
    reference: String(transaction.id),
    createdAt: transaction.created_at,
  };
}

async function getWallet(): Promise<WalletData> {
  const response = await serverHttp.get<ApiEnvelope<unknown>>("/wallet");
  return mapWalletResponse(response);
}

interface WalletTopUpDto {
  payment_url: string;
  success_url: string;
  fail_url: string;
}

/**
 * Creates a payment request; the balance changes only after the customer pays
 * at `paymentUrl`. Bruno also sends `account_id`; top-up omits it until the
 * backend confirms it is withdrawal-only (wallet-api.md §2).
 */
async function topUp(amount: number): Promise<Result<WalletTopUpPayment>> {
  try {
    const response = await serverHttp.post<ApiEnvelope<WalletTopUpDto>>("/wallet", {
      amount,
    });
    const data = response.data as Partial<WalletTopUpDto> | null;
    const payment_url = data?.payment_url;
    const success_url = data?.success_url;
    const fail_url = data?.fail_url;
    if (
      !isHttpsUrl(payment_url) ||
      !isHttpsUrl(success_url) ||
      !isHttpsUrl(fail_url)
    ) {
      throw new AppError("server");
    }
    return ok(
      {
        paymentUrl: payment_url,
        successUrl: success_url,
        failUrl: fail_url,
      },
      response.message,
    );
  } catch (error) {
    return fail(error);
  }
}

/**
 * Sends the amount to the chosen account. Success returns the new
 * transaction (status `pending` until the backend pays it out); the balance
 * is re-read from GET /wallet rather than adjusted here.
 */
async function withdraw({
  bankAccountId,
  amount,
}: WithdrawParams): Promise<Result<WalletTransaction>> {
  try {
    const accountId = Number(bankAccountId);
    // Account IDs come from GET /bank-accounts as numbers.
    if (!Number.isSafeInteger(accountId) || accountId < 1) {
      throw new AppError("validation", "wallet.bankAccountRequired");
    }
    const response = await serverHttp.post<ApiEnvelope<WalletTransactionDto>>(
      "/wallet/withdraw",
      { amount, account_id: accountId },
    );
    return ok(toWalletTransaction(response.data), response.message);
  } catch (error) {
    return fail(error);
  }
}

/** The authenticated wallet read, top-up, and withdrawal. */
export const walletApi: WalletApi = {
  getWallet,
  topUp,
  withdraw,
};
