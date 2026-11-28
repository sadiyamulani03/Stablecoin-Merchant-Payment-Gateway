import { BrowserProvider, ethers } from "ethers";
import {
  EscrowDeal,
  readEscrowDeal,
  openDeal,
  fundDeal,
  markShipped,
  approveDeal,
  claimAfterDeadline,
  reclaimIfNotShipped,
  cancelUnfunded,
  disputeDeal,
  signResolution,
  resolveTimeout,
  stake,
  unstake,
} from "@/lib/escrow";
import {
  ESCROW_ABI,
  DEPLOYMENTS,
  ESCROW_ADDRESS,
  ESCROW_DEPLOYED,
  type ChainKey,
} from "@/lib/config";

export default function EscrowPage() {
  return (
    <div>
      <h1>Trade Escrow</h1>
      <p>Polygon Amoy escrow contract: {ESCROW_ADDRESS}</p>
      <p>Deployed: {ESCROW_DEPLOYED ? "Yes" : "No"}</p>
    </div>
  );
}
