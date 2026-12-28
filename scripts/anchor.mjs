import { readFileSync, writeFileSync } from 'node:fs';
import { createWalletClient, createPublicClient, http, hexToBytes } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { bscTestnet } from 'viem/chains';
import './node-wasm-shim.mjs';
const E = await import('../src/engine.js');

const walletFile = JSON.parse(readFileSync('/workspace/tareas-pago/.agent-wallets/agent-wallets.json', 'utf8'));
let pk = walletFile.evm.private_key;
if (!pk.startsWith('0x')) pk = '0x' + pk;
const account = privateKeyToAccount(pk);
const rpc = E.BSC_TESTNET_RPC;
const pub = createPublicClient({ chain: bscTestnet, transport: http(rpc) });
const wallet = createWalletClient({ account, chain: bscTestnet, transport: http(rpc) });

const balance = await pub.getBalance({ address: account.address });
const gasPrice = await pub.getGasPrice();
console.log('address', account.address, 'balance wei', balance.toString(), 'gasPrice', gasPrice.toString());

const run = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const payload = E.anchorPayload({ runId: run.runId, merkleRoot: run.merkleRoot, fundingNoteCommitment: run.fundingNoteCommitment, employeeCount: run.employeeCount });
const data = E.encodeAnchorCalldata(payload);
const gas = await pub.estimateGas({ account: account.address, to: account.address, data, value: 0n });
const cost = gas * gasPrice;
console.log('anchor gas', gas.toString(), 'cost wei', cost.toString(), 'data bytes', (data.length - 2) / 2);
if (cost > balance) { console.log('INSUFFICIENT for anchor'); process.exit(2); }
const hash = await wallet.sendTransaction({ to: account.address, data, value: 0n, gas });
console.log('tx', hash);
const receipt = await pub.waitForTransactionReceipt({ hash });
console.log('status', receipt.status, 'block', receipt.blockNumber.toString());
writeFileSync('evidence-anchor.json', JSON.stringify({ txHash: hash, blockNumber: Number(receipt.blockNumber), status: receipt.status, from: account.address, to: account.address, payload, calldata: data, chainId: 97 }, null, 2));
