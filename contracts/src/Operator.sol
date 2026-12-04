// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {IBasicAccount} from "./IBasicAccount.sol";

contract Operator {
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

    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,address verifyingContract)");
    bytes32 private constant TRANSFER_TYPEHASH =
        keccak256("Transfer(uint256 chainId,uint8 kind,address token,uint256 maxAmount,uint256 minPrice)");
    bytes32 private constant WITHDRAWAL_TYPEHASH = keccak256(
        "Withdrawal(address account,uint256 nonce,uint256 deadline,uint256 destinationChainId,address destinationToken,address recipient,Transfer[] transfers)Transfer(uint256 chainId,uint8 kind,address token,uint256 maxAmount,uint256 minPrice)"
    );

    mapping(bytes32 withdrawalHash => mapping(uint256 index => bool)) private _ran;

    event TransferRan(bytes32 indexed withdrawalHash, uint256 indexed index, address indexed account, uint256 amount);

    error NotSignedByOwner();
    error WrongChain();
    error Expired();
    error AlreadyRun();
    error NothingToPull();
    error UnsupportedKind(uint8 kind);

    function run(Withdrawal calldata withdrawal, uint256 index, bytes calldata, bytes calldata signature) external {
        bytes32 digest = hashWithdrawal(withdrawal);
        if (ECDSA.recover(digest, signature) != IBasicAccount(withdrawal.account).owner()) revert NotSignedByOwner();
        if (block.timestamp > withdrawal.deadline) revert Expired();
        Transfer calldata transfer = withdrawal.transfers[index];
        if (transfer.chainId != block.chainid) revert WrongChain();
        if (_ran[digest][index]) revert AlreadyRun();
        if (transfer.kind != TRANSFER) revert UnsupportedKind(transfer.kind);
        _ran[digest][index] = true;
        IERC20 token = IERC20(transfer.token);
        uint256 amount = Math.min(transfer.maxAmount, token.balanceOf(withdrawal.account));
        if (amount == 0) revert NothingToPull();
        token.safeTransferFrom(withdrawal.account, withdrawal.recipient, amount);
        emit TransferRan(digest, index, withdrawal.account, amount);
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
