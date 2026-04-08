import {
  Connection,
  PublicKey,
  Keypair,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
  VersionedTransaction,
} from '@solana/web3.js';
import bs58 from 'bs58';
import config from '@/config';
import { getLogger } from '@/utils/logger';
import type { ExecutionResult } from '@/types/index';

const logger = getLogger('SolanaService');

export class SolanaService {
  private connection: Connection;
  private wallet: Keypair;
  private walletPublicKey: PublicKey;

  constructor() {
    this.connection = new Connection(config.solanaRpcEndpoint, {
      commitment: config.solanaCommitment,
      wsEndpoint: config.solanaWebsocketEndpoint,
    });

    try {
      const privateKeyBuffer = bs58.decode(config.walletPrivateKey);
      this.wallet = Keypair.fromSecretKey(privateKeyBuffer);
      this.walletPublicKey = this.wallet.publicKey;
      logger.info('Wallet initialized', { publicKey: this.walletPublicKey.toString() });
    } catch (error) {
      logger.error('Failed to initialize wallet', error instanceof Error ? error : new Error(String(error)));
      throw new Error('Invalid private key format');
    }
  }

  getConnection(): Connection {
    return this.connection;
  }

  getWallet(): Keypair {
    return this.wallet;
  }

  getWalletPublicKey(): PublicKey {
    return this.walletPublicKey;
  }

  async getBalance(): Promise<number> {
    try {
      const balance = await this.connection.getBalance(this.walletPublicKey);
      return balance / 1e9; // Convert lamports to SOL
    } catch (error) {
      logger.error('Failed to get balance', error instanceof Error ? error : new Error(String(error)));
      throw error;
    }
  }

  async getTokenBalance(mint: PublicKey, tokenAccount: PublicKey): Promise<number> {
    try {
      const balance = await this.connection.getTokenAccountBalance(tokenAccount);
      return parseFloat(balance.value.amount);
    } catch (error) {
      logger.error('Failed to get token balance', error instanceof Error ? error : new Error(String(error)));
      throw error;
    }
  }

  async sendTransaction(
    instructions: TransactionInstruction[],
    signers: Keypair[] = []
  ): Promise<ExecutionResult> {
    try {
      const recentBlockhash = (await this.connection.getLatestBlockhash(config.solanaCommitment)).blockhash;

      const transaction = new Transaction({
        recentBlockhash,
        feePayer: this.walletPublicKey,
      });

      transaction.add(...instructions);
      transaction.sign(this.wallet, ...signers);

      const txSignature = await sendAndConfirmTransaction(
        this.connection,
        transaction,
        [this.wallet, ...signers],
        { commitment: config.solanaCommitment }
      );

      logger.info('Transaction sent', { signature: txSignature });
      return { success: true, txSignature };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Transaction failed', error instanceof Error ? error : new Error(errorMessage));
      return { success: false, error: errorMessage };
    }
  }

  async sendVersionedTransaction(
    transaction: VersionedTransaction,
    signers: Keypair[] = []
  ): Promise<ExecutionResult> {
    try {
      transaction.sign([this.wallet, ...signers]);

      const txSignature = await this.connection.sendTransaction(transaction, {
        skipPreflight: false,
        maxRetries: 3,
      });

      await this.connection.confirmTransaction(txSignature, config.solanaCommitment);

      logger.info('Versioned transaction sent', { signature: txSignature });
      return { success: true, txSignature };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Versioned transaction failed', error instanceof Error ? error : new Error(errorMessage));
      return { success: false, error: errorMessage };
    }
  }

  async retryWithExponentialBackoff<T>(
    fn: () => Promise<T>,
    maxRetries: number = 3,
    initialDelayMs: number = 1000
  ): Promise<T> {
    let lastError: Error | undefined;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        const delayMs = initialDelayMs * Math.pow(2, attempt);
        logger.warn(`Attempt ${attempt + 1} failed, retrying in ${delayMs}ms`, { error: lastError.message });
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    throw lastError || new Error('Operation failed after retries');
  }

  async healthCheck(): Promise<boolean> {
    try {
      const slot = await this.connection.getSlot();
      const balance = await this.getBalance();
      logger.info('Health check passed', { slot, balance });
      return true;
    } catch (error) {
      logger.error('Health check failed', error instanceof Error ? error : new Error(String(error)));
      return false;
    }
  }
}

export const solanaService = new SolanaService();
