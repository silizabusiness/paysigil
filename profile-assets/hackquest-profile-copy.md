# HackQuest — Paysigil (AnomaPay track)

**Project name:** Paysigil

**One-line intro:** Private payroll receipts for AnomaPay: build a shielded payroll with the official SDK, then prove one payslip without opening the rest.

**Prize track:** AnomaPay — Onchain Privacy Made Easy

**Description:**

Paysigil is a private payroll and B2B payment desk for AnomaPay on BNB Smart Chain.

A public payroll publishes every salary. AnomaPay can shield the transfer, but a company still needs a receipt an employee or auditor can check. Paysigil builds the employer funding note and one shielded output note per employee with the official @anomaorg/anoma-app-sdk 2.0.1, using the live AnomaPay configuration for BNB Smart Chain. Each payslip is salted and committed to a Merkle root. A receipt opens exactly one employee line, includes the opening of that AnomaPay note, and carries a Merkle proof. The other salaries are not in the file.

The demo payroll root is anchored on BSC testnet:
https://testnet.bscscan.com/tx/0xd362683d52037d902430d8dff72652e84f1952fff7d2f0813ee2c32198a77ba2

The auditor desk recomputes the note commitment, the salted leaf and the Merkle proof, then reads the anchor transaction and compares its calldata.

AnomaPay has no public BSC testnet, so Paysigil does not claim a shielded settlement on testnet. It uses the real SDK note construction, reads the live BSC protocol adapter 0x96F77C57a9fD3C3bD9fa249dEd3D81335BFD053b, and anchors only the payroll root.

**Live demo:** https://silizabusiness.github.io/paysigil/

**GitHub:** https://github.com/silizabusiness/paysigil

**Demo video:** https://github.com/silizabusiness/paysigil/releases/download/v1.0.0/paysigil-demo.mp4

**Pitch deck:** https://github.com/silizabusiness/paysigil/releases/download/v1.0.0/paysigil-pitch-deck.pdf

**Logo:** profile-assets/logo.png
**Banner:** profile-assets/banner.png

## X post draft (English)

Paysigil — private payroll receipts for @anoma.

Pay the team privately. Prove one payslip.

Built with the official AnomaPay SDK on BNB Smart Chain:
• shielded output notes for each employee
• selective-disclosure receipts
• payroll root anchored on BSC testnet

Live: https://silizabusiness.github.io/paysigil/

#BNBChain #AnomaPay #Privacy
