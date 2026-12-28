# Paysigil

**Private payroll receipts for AnomaPay.** Pay the team privately. Prove one payslip.

![Paysigil banner](profile-assets/banner.png)

[![Live demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-7EE0D6)](https://silizabusiness.github.io/paysigil/)
[![Demo video](https://img.shields.io/badge/Demo%20Video-MP4%201080p-D7C39A)](https://github.com/silizabusiness/paysigil/releases/download/v1.0.0/paysigil-demo.mp4)
[![Pitch deck](https://img.shields.io/badge/Pitch%20Deck-PDF-blue)](https://github.com/silizabusiness/paysigil/releases/download/v1.0.0/paysigil-pitch-deck.pdf)
[![Tests](https://img.shields.io/badge/tests-11%2F11%20passing-brightgreen)](#tests)
[![AnomaPay SDK](https://img.shields.io/badge/AnomaPay%20SDK-2.0.1-black)](https://www.npmjs.com/package/@anomaorg/anoma-app-sdk)
[![Anchor](https://img.shields.io/badge/BSC%20testnet%20anchor-0xd36268…7ba2-yellow)](https://testnet.bscscan.com/tx/0xd362683d52037d902430d8dff72652e84f1952fff7d2f0813ee2c32198a77ba2)

- Live demo: https://silizabusiness.github.io/paysigil/
- Demo video: https://github.com/silizabusiness/paysigil/releases/download/v1.0.0/paysigil-demo.mp4
- Pitch deck: https://github.com/silizabusiness/paysigil/releases/download/v1.0.0/paysigil-pitch-deck.pdf
- Track: **AnomaPay — Onchain Privacy Made Easy** · BNB Privacy Hackathon

## What Paysigil does

A public payroll on BNB Smart Chain publishes every salary, every recipient and the treasury history. AnomaPay shields the transfer, but a company still needs a receipt: one payslip an employee, accountant or auditor can check, without opening the rest of the run.

Paysigil:

1. Loads a roster and checks every AnomaPay pay address with the official SDK checksum (135-byte, 184-character pay address).
2. Builds the employer funding note and one shielded output note per employee with `@anomaorg/anoma-app-sdk` 2.0.1, using the live AnomaPay configuration for BNB Smart Chain.
3. Salts each payslip and commits the run to a Merkle root.
4. Issues a selective-disclosure receipt for one employee: that line, the opening of that AnomaPay note, and a Merkle proof.
5. Anchors the payroll root on BSC testnet, so an auditor can confirm the root was published without seeing salaries.

## What Makes Paysigil Different

- **Real AnomaPay notes, not a mock pool.** Output notes are created by the official SDK transfer logic, with the live BSC transfer verifying key, forwarder and token addresses.
- **Selective disclosure bound to the note.** The receipt carries the encoded AnomaPay note. Verification recomputes the note commitment and checks that the disclosed amount equals the note quantity.
- **One slip, not the payroll.** A receipt does not contain the other employees' names or salaries. They appear only as Merkle siblings.
- **A public anchor that leaks nothing about pay.** The BSC testnet transaction stores the run id, Merkle root, funding-note commitment and employee count.
- **An auditor desk that reads the chain.** Verification fetches the anchor transaction and compares its calldata with the receipt.
- **Honest limits.** AnomaPay is live on BSC mainnet and has no public BSC testnet. Paysigil does not pretend to settle a shielded transfer on testnet, and it does not spend mainnet funds.

## Verify in 60 seconds

1. Open https://silizabusiness.github.io/paysigil/#verify
2. Click **Load demo receipt**.
3. The result should be **Valid**, including:
   - Pay address checksum (AnomaPay SDK)
   - AnomaPay note opening matches its commitment
   - Disclosed amount equals the shielded note quantity
   - Merkle proof reaches the payroll root
   - Anchor transaction found on BSC testnet
   - On-chain calldata equals the receipt anchor
4. Click **Tamper amount (demo)**. The result becomes **Rejected**.
5. Open the anchor: https://testnet.bscscan.com/tx/0xd362683d52037d902430d8dff72652e84f1952fff7d2f0813ee2c32198a77ba2

To build a fresh run: **Payroll → Load demo roster → Build shielded payroll → Issue selective receipts**.

## On-chain evidence

| Item | Value |
| --- | --- |
| AnomaPay protocol adapter, BSC mainnet | [`0x96F77C57a9fD3C3bD9fa249dEd3D81335BFD053b`](https://bscscan.com/address/0x96F77C57a9fD3C3bD9fa249dEd3D81335BFD053b) |
| AnomaPay transfer forwarder, BSC | `0x4902fdf89caa9f5957892367fe6ef2fa65daa607` |
| Demo payroll root | `0xb2bbc24cd88348451b715d96f49f3e8fa07255ff98525749a25a06331ad81ff6` |
| Anchor transaction, BSC testnet | [`0xd362683d52037d902430d8dff72652e84f1952fff7d2f0813ee2c32198a77ba2`](https://testnet.bscscan.com/tx/0xd362683d52037d902430d8dff72652e84f1952fff7d2f0813ee2c32198a77ba2) |
| Anchor block | 151077957 |
| Issuer | `0x5B99Ad394FDCFbbB69692c8743fD3f16aa46A94D` |

The anchor is a BSC testnet transaction whose calldata is `PAYSIGIL1:` followed by canonical JSON:

```json
{"employeeCount":4,"fundingNoteCommitment":"0xf2e63f181c8c4b05a75c221696c951a60f5035fe39c92386399433d1747889e1","merkleRoot":"0xb2bbc24cd88348451b715d96f49f3e8fa07255ff98525749a25a06331ad81ff6","runId":"PS-2026-12-DEMO","v":1}
```

No contract was deployed: the isolated testnet wallet only had enough tBNB for calldata anchors, and a calldata anchor is enough to publish and later re-read the root.

## Tests

```bash
npm install
npm test
```

`npm test` runs 11 checks: amount parsing, pay-address checksums, shielded note construction, Merkle receipts, selective disclosure (other employees absent), tampered amounts, swapped note openings, broken proofs, and the published anchored demo receipts.

Build the site:

```bash
npm run build
```

## Privacy boundary

- Inside the AnomaPay shielded pool, sender, receiver and amount are hidden from public observers.
- Deposits and withdrawals reveal the public wallet that entered or left the pool.
- The proving service sees witness data while it builds a proof.
- A Paysigil receipt reveals the one payslip it opens.
- The anchor reveals the payroll root and the employee count, not salaries or pay addresses.

## License

MIT
