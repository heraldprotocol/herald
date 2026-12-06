// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Operator} from "../src/Operator.sol";
import {ReceivingAddressTest} from "./ReceivingAddressTest.sol";

contract OperatorTest is ReceivingAddressTest {
    uint256 constant BASE_SEPOLIA = 84_532;
    uint256 constant ARBITRUM_SEPOLIA = 421_614;
    uint8 constant BRIDGE = 0;
    uint8 constant TRANSFER = 1;
    uint8 constant SWAP = 2;

    Operator operator;
    address recipient = makeAddr("recipient");

    function setUp() public {
        _forkAndDeployAccount();
        operator = new Operator();
        _setUpAccount(address(operator));
        deal(USDC, address(account), 5_000_000);
    }

    function test_transferPaysTheRecipientAndLeavesNothingInTheOperator() public {
        Operator.Withdrawal memory withdrawal = _withdrawal(_transfer(BASE_SEPOLIA, 3_000_000));
        bytes memory signature = _sign(signerKey, withdrawal);
        bytes32 withdrawalHash = operator.hashWithdrawal(withdrawal);

        vm.expectEmit(address(operator));
        emit Operator.TransferRan(withdrawalHash, 0, address(account), 3_000_000);
        vm.prank(relayer);
        operator.run(withdrawal, 0, "", signature);

        assertEq(IERC20(USDC).balanceOf(recipient), 3_000_000);
        assertEq(IERC20(USDC).balanceOf(address(account)), 2_000_000);
        assertEq(IERC20(USDC).balanceOf(address(operator)), 0);
    }

    function test_refusesAnApprovalNotSignedByTheSigner() public {
        Operator.Withdrawal memory withdrawal = _withdrawal(_transfer(BASE_SEPOLIA, 3_000_000));
        (, uint256 strangerKey) = makeAddrAndKey("stranger");
        bytes memory signature = _sign(strangerKey, withdrawal);

        vm.expectRevert(Operator.WrongSigner.selector);
        operator.run(withdrawal, 0, "", signature);
    }

    function test_refusesAWithdrawalChangedAfterTheApproval() public {
        Operator.Withdrawal memory withdrawal = _withdrawal(_transfer(BASE_SEPOLIA, 3_000_000));
        bytes memory signature = _sign(signerKey, withdrawal);
        withdrawal.recipient = relayer;

        vm.expectRevert(Operator.WrongSigner.selector);
        operator.run(withdrawal, 0, "", signature);
    }

    function test_refusesAWithdrawalWithAnySignedFieldChanged() public {
        for (uint256 field; field < 10; field++) {
            Operator.Withdrawal memory withdrawal = _withdrawal(_transfer(BASE_SEPOLIA, 3_000_000));
            bytes memory signature = _sign(signerKey, withdrawal);
            _tamper(withdrawal, field);

            vm.expectRevert(Operator.WrongSigner.selector);
            operator.run(withdrawal, 0, "", signature);
        }
        assertEq(IERC20(USDC).balanceOf(address(account)), 5_000_000);
    }

    function test_refusesAWithdrawalMovedToAnotherAccount() public {
        Operator.Withdrawal memory withdrawal = _withdrawal(_transfer(BASE_SEPOLIA, 3_000_000));
        bytes memory signature = _sign(signerKey, withdrawal);
        withdrawal.account = makeAddr("another account");

        vm.expectRevert();
        operator.run(withdrawal, 0, "", signature);
    }

    function test_refusesATransferForAnotherChain() public {
        Operator.Withdrawal memory withdrawal = _withdrawal(_transfer(ARBITRUM_SEPOLIA, 3_000_000));
        bytes memory signature = _sign(signerKey, withdrawal);

        vm.expectRevert(Operator.WrongChain.selector);
        operator.run(withdrawal, 0, "", signature);
    }

    function test_refusesAnApprovalPastItsDeadline() public {
        Operator.Withdrawal memory withdrawal = _withdrawal(_transfer(BASE_SEPOLIA, 3_000_000));
        bytes memory signature = _sign(signerKey, withdrawal);
        vm.warp(withdrawal.deadline + 1);

        vm.expectRevert(Operator.Expired.selector);
        operator.run(withdrawal, 0, "", signature);
    }

    function test_runsAtTheDeadline() public {
        Operator.Withdrawal memory withdrawal = _withdrawal(_transfer(BASE_SEPOLIA, 3_000_000));
        bytes memory signature = _sign(signerKey, withdrawal);
        vm.warp(withdrawal.deadline);

        operator.run(withdrawal, 0, "", signature);

        assertEq(IERC20(USDC).balanceOf(recipient), 3_000_000);
    }

    function test_refusesATransferThatAlreadyRan() public {
        Operator.Withdrawal memory withdrawal = _withdrawal(_transfer(BASE_SEPOLIA, 1_000_000));
        bytes memory signature = _sign(signerKey, withdrawal);
        operator.run(withdrawal, 0, "", signature);

        vm.expectRevert(Operator.AlreadyRun.selector);
        operator.run(withdrawal, 0, "", signature);
    }

    function test_neverPullsMoreThanMaxAmount() public {
        Operator.Withdrawal memory withdrawal = _withdrawal(_transfer(BASE_SEPOLIA, 1_000_000));

        operator.run(withdrawal, 0, "", _sign(signerKey, withdrawal));

        assertEq(IERC20(USDC).balanceOf(recipient), 1_000_000);
        assertEq(IERC20(USDC).balanceOf(address(account)), 4_000_000);
    }

    function test_pullsTheWholeBalanceWhenItIsBelowMaxAmount() public {
        Operator.Withdrawal memory withdrawal = _withdrawal(_transfer(BASE_SEPOLIA, 8_000_000));

        operator.run(withdrawal, 0, "", _sign(signerKey, withdrawal));

        assertEq(IERC20(USDC).balanceOf(recipient), 5_000_000);
        assertEq(IERC20(USDC).balanceOf(address(account)), 0);
    }

    function test_refusesToRunWithNothingToPullSoTheTransferCanRunLater() public {
        Operator.Withdrawal memory withdrawal = _withdrawal(_transfer(BASE_SEPOLIA, 1_000_000));
        bytes memory signature = _sign(signerKey, withdrawal);
        deal(USDC, address(account), 0);

        vm.expectRevert(Operator.NothingToPull.selector);
        operator.run(withdrawal, 0, "", signature);

        deal(USDC, address(account), 1_000_000);
        operator.run(withdrawal, 0, "", signature);
        assertEq(IERC20(USDC).balanceOf(recipient), 1_000_000);
    }

    function test_refusesUnknownKinds() public {
        Operator.Transfer memory transfer = _transfer(BASE_SEPOLIA, 1_000_000);
        transfer.kind = 3;
        Operator.Withdrawal memory withdrawal = _withdrawal(transfer);
        bytes memory signature = _sign(signerKey, withdrawal);

        vm.expectRevert(abi.encodeWithSelector(Operator.UnsupportedKind.selector, 3));
        operator.run(withdrawal, 0, "", signature);
    }

    function test_refusesABridgeOnAChainWithNoPinnedSpokePool() public {
        Operator.Transfer memory transfer = _transfer(BASE_SEPOLIA, 1_000_000);
        transfer.kind = BRIDGE;
        Operator.Withdrawal memory withdrawal = _withdrawal(transfer);
        bytes memory signature = _sign(signerKey, withdrawal);
        address pool = makeAddr("pool");

        vm.expectRevert(abi.encodeWithSelector(Operator.UnpinnedTarget.selector, pool));
        operator.run(withdrawal, 0, abi.encode(pool, hex"7b939232"), signature);

        assertEq(IERC20(USDC).balanceOf(address(account)), 5_000_000);
    }

    function test_oneApprovalRunsATransferOnEachChainItNames() public {
        Operator.Transfer[] memory transfers = new Operator.Transfer[](2);
        transfers[0] = _transfer(BASE_SEPOLIA, 1_000_000);
        transfers[1] = _transfer(ARBITRUM_SEPOLIA, 2_000_000);
        Operator.Withdrawal memory withdrawal = _withdrawal(transfers);
        bytes memory signature = _sign(signerKey, withdrawal);

        operator.run(withdrawal, 0, "", signature);
        vm.chainId(ARBITRUM_SEPOLIA);
        operator.run(withdrawal, 1, "", signature);

        assertEq(IERC20(USDC).balanceOf(recipient), 3_000_000);
    }

    function _tamper(Operator.Withdrawal memory withdrawal, uint256 field) private view {
        Operator.Transfer memory transfer = withdrawal.transfers[0];
        if (field == 0) withdrawal.nonce += 1;
        else if (field == 1) withdrawal.deadline += 1;
        else if (field == 2) withdrawal.destinationChainId = ARBITRUM_SEPOLIA;
        else if (field == 3) withdrawal.destinationToken = address(operator);
        else if (field == 4) withdrawal.recipient = relayer;
        else if (field == 5) transfer.chainId = ARBITRUM_SEPOLIA;
        else if (field == 6) transfer.kind = SWAP;
        else if (field == 7) transfer.token = address(operator);
        else if (field == 8) transfer.maxAmount += 1;
        else if (field == 9) transfer.minPrice += 1;
    }

    function _transfer(uint256 chainId, uint256 maxAmount) private pure returns (Operator.Transfer memory) {
        return Operator.Transfer({chainId: chainId, kind: TRANSFER, token: USDC, maxAmount: maxAmount, minPrice: 0});
    }

    function _withdrawal(Operator.Transfer memory transfer) private view returns (Operator.Withdrawal memory) {
        Operator.Transfer[] memory transfers = new Operator.Transfer[](1);
        transfers[0] = transfer;
        return _withdrawal(transfers);
    }

    function _withdrawal(Operator.Transfer[] memory transfers) private view returns (Operator.Withdrawal memory) {
        return Operator.Withdrawal({
            account: address(account),
            nonce: 1,
            deadline: block.timestamp + 30 minutes,
            destinationChainId: BASE_SEPOLIA,
            destinationToken: USDC,
            recipient: recipient,
            transfers: transfers
        });
    }

    function _sign(uint256 key, Operator.Withdrawal memory withdrawal) private view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, operator.hashWithdrawal(withdrawal));
        return abi.encodePacked(r, s, v);
    }
}
