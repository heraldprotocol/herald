// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {IBasicAccount} from "./IBasicAccount.sol";

contract Operator is ReentrancyGuardTransient {
    using SafeERC20 for IERC20;

    struct Transfer {
        uint256 chainId;
        uint8 kind;
        address token;
        uint256 maxAmount;
        uint256 minPrice;
    }

    struct Withdrawal {
        address account;
        uint256 nonce;
        uint256 deadline;
        uint256 destinationChainId;
        address destinationToken;
        address recipient;
        Transfer[] transfers;
    }

    uint8 private constant TRANSFER = 1;
    uint8 private constant SWAP = 2;

    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,address verifyingContract)");
    bytes32 private constant TRANSFER_TYPEHASH =
        keccak256("Transfer(uint256 chainId,uint8 kind,address token,uint256 maxAmount,uint256 minPrice)");
    bytes32 private constant WITHDRAWAL_TYPEHASH = keccak256(
        "Withdrawal(address account,uint256 nonce,uint256 deadline,uint256 destinationChainId,address destinationToken,address recipient,Transfer[] transfers)Transfer(uint256 chainId,uint8 kind,address token,uint256 maxAmount,uint256 minPrice)"
    );

    mapping(bytes32 withdrawalHash => mapping(uint256 index => bool)) private _ran;

    event TransferRan(bytes32 indexed withdrawalHash, uint256 indexed index, address indexed account, uint256 amount);

    error WrongSigner();
    error WrongChain();
    error Expired();
    error AlreadyRun();
    error NothingToPull();
    error UnsupportedKind(uint8 kind);
    error UnpinnedTarget(address target);
    error BelowMinPrice(uint256 received, uint256 minimum);

    function run(Withdrawal calldata withdrawal, uint256 index, bytes calldata route, bytes calldata signature)
        external
        nonReentrant
    {
        bytes32 digest = hashWithdrawal(withdrawal);
        if (ECDSA.recover(digest, signature) != IBasicAccount(withdrawal.account).owner()) revert WrongSigner();
        if (block.timestamp > withdrawal.deadline) revert Expired();
        Transfer calldata transfer = withdrawal.transfers[index];
        if (transfer.chainId != block.chainid) revert WrongChain();
        if (_ran[digest][index]) revert AlreadyRun();
        if (transfer.kind != TRANSFER && transfer.kind != SWAP) revert UnsupportedKind(transfer.kind);
        _ran[digest][index] = true;
        IERC20 token = IERC20(transfer.token);
        uint256 amount = Math.min(transfer.maxAmount, token.balanceOf(withdrawal.account));
        if (amount == 0) revert NothingToPull();
        if (transfer.kind == TRANSFER) {
            token.safeTransferFrom(withdrawal.account, withdrawal.recipient, amount);
        } else {
            _swap(withdrawal, transfer, amount, route);
        }
        emit TransferRan(digest, index, withdrawal.account, amount);
    }

    function universalRouter() public view returns (address) {
        if (block.chainid == 8453) return 0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40;
        if (block.chainid == 42_161) return 0x2d01411773c8C24805306E89A41F7855C3c4Fe65;
        if (block.chainid == 5042) return 0x8702463e73f74d0b6765aBceb314Ef07aCb92650;
        if (block.chainid == 4663) return 0x204FAca1764B154221e35c0d20aBb3c525710498;
        if (block.chainid == 143) return 0xa6CE4F10d83dBdDAc17E68e1837ca9cE6a1b596e;
        if (block.chainid == 84_532) return 0x8702463e73f74d0b6765aBceb314Ef07aCb92650;
        return address(0);
    }

    function _swap(Withdrawal calldata withdrawal, Transfer calldata transfer, uint256 amount, bytes calldata route)
        private
    {
        (address target, bytes memory data) = abi.decode(route, (address, bytes));
        address router = universalRouter();
        if (router == address(0) || target != router) revert UnpinnedTarget(target);
        uint256 minimum = Math.mulDiv(
            amount, transfer.minPrice, 10 ** IERC20Metadata(transfer.token).decimals(), Math.Rounding.Ceil
        );
        uint256 before = _balanceOf(withdrawal.destinationToken, withdrawal.recipient);
        IERC20(transfer.token).safeTransferFrom(withdrawal.account, router, amount);
        Address.functionCall(router, data);
        uint256 afterSwap = _balanceOf(withdrawal.destinationToken, withdrawal.recipient);
        uint256 received = afterSwap > before ? afterSwap - before : 0;
        if (received < minimum) revert BelowMinPrice(received, minimum);
    }

    function _balanceOf(address token, address holder) private view returns (uint256) {
        return token == address(0) ? holder.balance : IERC20(token).balanceOf(holder);
    }

    function hashWithdrawal(Withdrawal calldata withdrawal) public view returns (bytes32) {
        return MessageHashUtils.toTypedDataHash(_domainSeparator(), _structHash(withdrawal));
    }

    function _domainSeparator() private view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN_TYPEHASH, keccak256("Herald Operator"), keccak256("1"), address(this)));
    }

    function _structHash(Withdrawal calldata withdrawal) private pure returns (bytes32) {
        bytes32[] memory transferHashes = new bytes32[](withdrawal.transfers.length);
        for (uint256 i; i < transferHashes.length; i++) {
            Transfer calldata transfer = withdrawal.transfers[i];
            transferHashes[i] = keccak256(
                abi.encode(
                    TRANSFER_TYPEHASH,
                    transfer.chainId,
                    transfer.kind,
                    transfer.token,
                    transfer.maxAmount,
                    transfer.minPrice
                )
            );
        }
        return keccak256(
            abi.encode(
                WITHDRAWAL_TYPEHASH,
                withdrawal.account,
                withdrawal.nonce,
                withdrawal.deadline,
                withdrawal.destinationChainId,
                withdrawal.destinationToken,
                withdrawal.recipient,
                keccak256(abi.encodePacked(transferHashes))
            )
        );
    }
}
