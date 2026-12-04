// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ReceivingAddressFactory} from "../src/ReceivingAddressFactory.sol";
import {Blox, IBlox} from "./bloxchain/IBlox.sol";

contract AccountSetupTest is Test {
    uint256 constant FORK_BLOCK = 67_261_000;
    address constant USDC = 0x036CbD53842c5426634e7929541eC2318f3dCF7e;
    address constant SPENDER = 0x000000000000000000000000000000000000dEaD;
    string constant APPROVE_SIGNATURE = "approve(address,uint256)";
    bytes4 constant APPROVE_SELECTOR = IERC20.approve.selector;
    bytes32 constant ERC20_APPROVE = keccak256("ERC20_APPROVE");

    address relayer = makeAddr("relayer");
    address signer;
    uint256 signerKey;
    IBlox account;

    function setUp() public {
        vm.createSelectFork(vm.envOr("BASE_SEPOLIA_RPC_URL", string("https://sepolia.base.org")), FORK_BLOCK);
        (signer, signerKey) = makeAddrAndKey("signer");
        ReceivingAddressFactory factory = new ReceivingAddressFactory(relayer);
        account = IBlox(factory.deploy(signer, 0));
    }

    function test_threeSetupMetaTransactionsApproveTheSpenderForTheMaximum() public {
        vm.startPrank(relayer);
        account.guardConfigBatchRequestAndApprove(
            _signed(IBlox.guardConfigBatchRequestAndApprove.selector, _guardBatch())
        );
        account.roleConfigBatchRequestAndApprove(_signed(IBlox.roleConfigBatchRequestAndApprove.selector, _roleBatch()));
        account.requestAndApproveExecution(_signed(IBlox.requestAndApproveExecution.selector, _approval()));
        vm.stopPrank();

        assertEq(IERC20(USDC).allowance(address(account), SPENDER), type(uint256).max);
    }

    function test_setupCannotBeSubmittedByAnyoneButTheRelayer() public {
        Blox.MetaTransaction memory guardBatch =
            _signed(IBlox.guardConfigBatchRequestAndApprove.selector, _guardBatch());

        vm.prank(makeAddr("stranger"));
        vm.expectRevert();
        account.guardConfigBatchRequestAndApprove(guardBatch);
    }

    struct Call {
        address target;
        uint256 gasLimit;
        bytes32 operationType;
        bytes4 executionSelector;
        bytes executionParams;
    }

    function _guardBatch() private view returns (Call memory) {
        Blox.TxAction[] memory supported = new Blox.TxAction[](2);
        supported[0] = Blox.TxAction.SIGN_META_REQUEST_AND_APPROVE;
        supported[1] = Blox.TxAction.EXECUTE_META_REQUEST_AND_APPROVE;

        Blox.GuardConfigAction[] memory actions = new Blox.GuardConfigAction[](2);
        actions[0] = Blox.GuardConfigAction(
            Blox.GuardConfigActionType.REGISTER_FUNCTION, abi.encode(APPROVE_SIGNATURE, "ERC20_APPROVE", supported)
        );
        actions[1] = Blox.GuardConfigAction(
            Blox.GuardConfigActionType.ADD_TARGET_TO_WHITELIST, abi.encode(APPROVE_SELECTOR, USDC)
        );

        return Call(
            address(account),
            1_000_000,
            Blox.CONTROLLER_CONFIG_BATCH,
            Blox.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR,
            abi.encode(actions)
        );
    }

    function _roleBatch() private view returns (Call memory) {
        bytes4[] memory handlers = new bytes4[](1);
        handlers[0] = APPROVE_SELECTOR;

        Blox.RoleConfigAction[] memory actions = new Blox.RoleConfigAction[](2);
        actions[0] = Blox.RoleConfigAction(
            Blox.RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
            abi.encode(
                Blox.OWNER_ROLE,
                Blox.FunctionPermission(APPROVE_SELECTOR, _bit(Blox.TxAction.SIGN_META_REQUEST_AND_APPROVE), handlers)
            )
        );
        actions[1] = Blox.RoleConfigAction(
            Blox.RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
            abi.encode(
                Blox.BROADCASTER_ROLE,
                Blox.FunctionPermission(
                    APPROVE_SELECTOR, _bit(Blox.TxAction.EXECUTE_META_REQUEST_AND_APPROVE), handlers
                )
            )
        );

        return Call(
            address(account),
            2_000_000,
            Blox.ROLE_CONFIG_BATCH,
            Blox.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR,
            abi.encode(actions)
        );
    }

    function _approval() private pure returns (Call memory) {
        return Call(USDC, 100_000, ERC20_APPROVE, APPROVE_SELECTOR, abi.encode(SPENDER, type(uint256).max));
    }

    function _signed(bytes4 handlerSelector, Call memory call)
        private
        view
        returns (Blox.MetaTransaction memory metaTx)
    {
        Blox.MetaTxParams memory params = account.createMetaTxParams(
            address(account), handlerSelector, Blox.TxAction.SIGN_META_REQUEST_AND_APPROVE, 1 hours, 0, signer
        );
        metaTx = account.generateUnsignedMetaTransactionForNew(
            signer,
            call.target,
            0,
            call.gasLimit,
            call.operationType,
            call.executionSelector,
            call.executionParams,
            params
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, metaTx.message);
        metaTx.signature = abi.encodePacked(r, s, v);
    }

    function _bit(Blox.TxAction action) private pure returns (uint16) {
        return uint16(1) << uint8(action);
    }
}
