// FILE: src/components/providers/WalletProvider.tsx - SOLANA WALLET CONTEXT FOR THE WHOLE APP
// KEYWORDS: React context providers (ConnectionProvider, WalletProvider, WalletModalProvider),
// wallet adapters (Phantom, Solflare), useMemo for stable instances, autoConnect,
// NEXT_PUBLIC_ env var (exposed to the browser). It is optional UX: linking a wallet is an upgrade;
// the app also has the in-browser identity.
// 'use client': wallet adapters use browser APIs.
"use client";

// useMemo keeps the adapter instances stable across renders.
import { useMemo } from "react";
// ConnectionProvider = the RPC connection; the wallet provider is renamed to avoid clashing with
// our own component name.
import { ConnectionProvider, WalletProvider as SolanaWalletProvider } from "@solana/wallet-adapter-react";
// Provides the 'Select wallet' modal used by WalletMultiButton.
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
// Adapters for the Phantom and Solflare browser wallets.
import { PhantomWalletAdapter, SolflareWalletAdapter } from "@solana/wallet-adapter-wallets";
// Helper that returns the standard RPC URL for a cluster.
import { clusterApiUrl } from "@solana/web3.js";
// Default wallet-modal styles.
import "@solana/wallet-adapter-react-ui/styles.css";

// Wrap the app so any component can call useWallet().
export function WalletProvider({ children }: { children: React.ReactNode }) {
  // RPC endpoint: NEXT_PUBLIC_SOLANA_RPC if set (the NEXT_PUBLIC_ prefix is what makes it visible
  // in client code), otherwise devnet.
  // Use the RPC override from env if available, otherwise default to devnet.
  // Note: NEXT_PUBLIC is required to access env vars in client components.
  // useMemo with [] = computed once.
  const endpoint = useMemo(
    () => process.env.NEXT_PUBLIC_SOLANA_RPC || clusterApiUrl("devnet"),
    []
  );

  // The supported wallets, created once (re-creating adapters every render would break connection
  // state).
  const wallets = useMemo(
    () => [new PhantomWalletAdapter(), new SolflareWalletAdapter()],
    []
  );

  // Provider nesting order: connection -> wallets (autoConnect reconnects a previously approved
  // wallet) -> modal -> the app.
  return (
    <ConnectionProvider endpoint={endpoint}>
      <SolanaWalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </SolanaWalletProvider>
    </ConnectionProvider>
  );
}
