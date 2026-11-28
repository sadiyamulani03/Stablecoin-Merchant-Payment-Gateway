# Known Limitations

This is a testnet-oriented single-chain escrow product on Polygon Amoy. It is not a production-complete regulated payments product.

Not implemented or activated in this build:
- ERC-4337 account abstraction, passkey/Web3Auth integration, or a gas sponsorship Paymaster.
- Real DDSC or AE Coin token contracts; only a test 2-decimal ERC-20 (mDDSC) is used on Polygon Amoy.
- Jumio/Onfido KYC, Twilio SMS, Envio indexing, licensed fiat settlement, bridge, or partner bank integrations.
- Production Auth.js session integration; merchant API authentication uses JWT and bcrypt.
- Automated background charges or automated webhook event delivery. Escrow actions are contract transactions signed by the relevant party.
- Full Arabic RTL layout and production translation workflow; starter English/Arabic message dictionaries are included.

The escrow token (mDDSC) has unrestricted mint for testnet use only. The escrow contract is an OpenZeppelin Ownable contract; ownership transfer is single-step and immediate (`transferOwnership`), so verify the destination address before broadcasting.

Disputes and resolution actions are contract transactions and can be rejected on-chain. The backend verifies deal status independently via RPC; frontend-provided status is never trusted.
