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

    uint8 private constant BRIDGE = 0;
    uint8 private constant TRANSFER = 1;
    uint8 private constant SWAP = 2;

    bytes4 private constant DEPOSIT_V3 = 0x7b939232;
    uint256 private constant DEPOSIT_WORDS = 13;
    uint256 private constant MESSAGE_OFFSET = 12 * 32;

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
    error MalformedBridge();
    error WrongBridgeRecipient(address recipient);
    error WrongRefundAddress(address depositor);
    error WrongBridgeDestination(uint256 chainId);
    error WrongBridgeToken(address token);
    error BridgeAmountTooLarge(uint256 inputAmount, uint256 available);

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
        if (transfer.kind > SWAP) revert UnsupportedKind(transfer.kind);
        _ran[digest][index] = true;
        IERC20 token = IERC20(transfer.token);
        uint256 amount = Math.min(transfer.maxAmount, token.balanceOf(withdrawal.account));
        if (amount == 0) revert NothingToPull();
        if (transfer.kind == TRANSFER) {
            token.safeTransferFrom(withdrawal.account, withdrawal.recipient, amount);
        } else if (transfer.kind == SWAP) {
            _swap(withdrawal, transfer, amount, route);
        } else {
            amount = _bridge(withdrawal, transfer, amount, route);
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

    function spokePool() public view returns (address) {
        if (block.chainid == 8453) return 0x09aea4b2242abC8bb4BB78D537A67a245A7bEC64;
        if (block.chainid == 42_161) return 0xe35e9842fceaCA96570B734083f4a58e8F7C5f2A;
        if (block.chainid == 5042) return 0x9b4A302A548c7e313c2b74C461db7b84d3074A84;
        if (block.chainid == 4663) return 0xD29C85F15DF544bA632C9E25829fd29d767d7978;
        if (block.chainid == 143) return 0xd2ecb3afe598b746F8123CaE365a598DA831A449;
        return address(0);
    }

    function stablecoin(uint256 chainId) public pure returns (address) {
        if (chainId == 8453) return 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
        if (chainId == 42_161) return 0xaf88d065e77c8cC2239327C5EDb3A432268e5831;
        if (chainId == 5042) return 0x3600000000000000000000000000000000000000;
        if (chainId == 4663) return 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
        if (chainId == 143) return 0x754704Bc059F8C67012fEd69BC8A327a5aafb603;
        return address(0);
    }

    function _bridge(
        Withdrawal calldata withdrawal,
        Transfer calldata transfer,
        uint256 available,
        bytes calldata route
    ) private returns (uint256) {
        (address target, bytes calldata data) = _target(route);
        address pool = spokePool();
        if (pool == address(0) || target != pool) revert UnpinnedTarget(target);
        uint256 inputAmount = _checkDeposit(withdrawal, transfer, available, data);
        IERC20 token = IERC20(transfer.token);
        uint256 held = token.balanceOf(address(this));
        token.safeTransferFrom(withdrawal.account, address(this), inputAmount);
        token.forceApprove(pool, inputAmount);
        Address.functionCall(pool, data);
        token.forceApprove(pool, 0);
        uint256 left = token.balanceOf(address(this)) - held;
        if (left > 0) token.safeTransfer(withdrawal.account, left);
        return inputAmount - left;
    }

    function _target(bytes calldata route) private pure returns (address target, bytes calldata data) {
        if (route.length < 96 || _word(route, 1) != 64) revert MalformedBridge();
        uint256 length = _word(route, 2);
        if (route.length != 96 + ((length + 31) / 32) * 32) revert MalformedBridge();
        target = _address(route, 0);
        data = route[96:96 + length];
    }

    function _checkDeposit(
        Withdrawal calldata withdrawal,
        Transfer calldata transfer,
        uint256 available,
        bytes calldata data
    ) private view returns (uint256 inputAmount) {
        if (data.length != 4 + DEPOSIT_WORDS * 32 || bytes4(data[:4]) != DEPOSIT_V3) {
            revert MalformedBridge();
        }
        bytes calldata deposit = data[4:];
        if (_word(deposit, 11) != MESSAGE_OFFSET || _word(deposit, 12) != 0) revert MalformedBridge();
        address depositor = _address(deposit, 0);
        if (depositor != withdrawal.account) revert WrongRefundAddress(depositor);
        address recipient = _address(deposit, 1);
        if (recipient != withdrawal.account) revert WrongBridgeRecipient(recipient);
        uint256 destination = _word(deposit, 6);
        if (destination != withdrawal.destinationChainId || destination == block.chainid) {
            revert WrongBridgeDestination(destination);
        }
        address inputToken = _address(deposit, 2);
        if (inputToken != transfer.token) revert WrongBridgeToken(inputToken);
        address outputToken = _address(deposit, 3);
        if (outputToken == address(0) || outputToken != stablecoin(destination)) revert WrongBridgeToken(outputToken);
        inputAmount = _word(deposit, 4);
        if (inputAmount == 0) revert NothingToPull();
        if (inputAmount > available) revert BridgeAmountTooLarge(inputAmount, available);
        uint256 minimum = _minimumOutput(transfer, inputAmount);
        uint256 outputAmount = _word(deposit, 5);
        if (outputAmount < minimum) revert BelowMinPrice(outputAmount, minimum);
    }

    function _word(bytes calldata data, uint256 index) private pure returns (uint256) {
        return uint256(bytes32(data[index * 32:index * 32 + 32]));
    }

    function _address(bytes calldata data, uint256 index) private pure returns (address) {
        uint256 word = _word(data, index);
        if (word >> 160 != 0) revert MalformedBridge();
        return address(uint160(word));
    }

    function _swap(Withdrawal calldata withdrawal, Transfer calldata transfer, uint256 amount, bytes calldata route)
        private
    {
        (address target, bytes memory data) = abi.decode(route, (address, bytes));
        address router = universalRouter();
        if (router == address(0) || target != router) revert UnpinnedTarget(target);
        uint256 minimum = _minimumOutput(transfer, amount);
        uint256 before = _balanceOf(withdrawal.destinationToken, withdrawal.recipient);
        IERC20(transfer.token).safeTransferFrom(withdrawal.account, router, amount);
        Address.functionCall(router, data);
        uint256 afterSwap = _balanceOf(withdrawal.destinationToken, withdrawal.recipient);
        uint256 received = afterSwap > before ? afterSwap - before : 0;
        if (received < minimum) revert BelowMinPrice(received, minimum);
    }

    function _minimumOutput(Transfer calldata transfer, uint256 amountIn) private view returns (uint256) {
        return
            Math.mulDiv(
                amountIn, transfer.minPrice, 10 ** IERC20Metadata(transfer.token).decimals(), Math.Rounding.Ceil
            );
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
