// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ReceivingAddressFactory} from "../src/ReceivingAddressFactory.sol";
import {Blox, IBlox} from "./bloxchain/IBlox.sol";
import {ReceivingAddressTest} from "./ReceivingAddressTest.sol";

contract AccountSetupMessagesTest is ReceivingAddressTest {
    string constant FIXTURES = "../packages/core/tests/fixtures/account-setup/messages.json";

    string json;
    address operator;
    uint256 deadline;

    function setUp() public {
        vm.createSelectFork(vm.envOr("BASE_SEPOLIA_RPC_URL", string("https://sepolia.base.org")), FORK_BLOCK);
        json = vm.readFile(FIXTURES);
        relayer = vm.parseJsonAddress(json, ".relayer");
        operator = vm.parseJsonAddress(json, ".operator");
        deadline = vm.parseJsonUint(json, ".deadline");
        (signer, signerKey) = makeAddrAndKey("signer");
        assertEq(signer, vm.parseJsonAddress(json, ".signer"));
        assertEq(USDC, vm.parseJsonAddress(json, ".stablecoin"));

        address factory = vm.parseJsonAddress(json, ".factory");
        deployCodeTo("ReceivingAddressFactory.sol:ReceivingAddressFactory", abi.encode(relayer), factory);
        account = IBlox(ReceivingAddressFactory(factory).deploy(signer, 0));
        assertEq(address(account), vm.parseJsonAddress(json, ".account"));
    }

    function test_coreBuildsTheDigestsTheAccountSignsAndCalldataTheRelayerCanSubmit() public {
        _checkAndSubmit(0, IBlox.guardConfigBatchRequestAndApprove.selector, _guardBatch());
        _checkAndSubmit(1, IBlox.roleConfigBatchRequestAndApprove.selector, _roleBatch());
        _checkAndSubmit(2, IBlox.requestAndApproveExecution.selector, _approval(operator));

        assertEq(IERC20(USDC).allowance(address(account), operator), type(uint256).max);
    }

    function _checkAndSubmit(uint256 index, bytes4 handlerSelector, Call memory call) private {
        string memory path = string.concat(".messages[", vm.toString(index), "]");
        assertEq(vm.parseJsonUint(json, string.concat(path, ".nonce")), index);
        assertEq(
            _contractDigest(handlerSelector, call),
            vm.parseJsonBytes32(json, string.concat(path, ".digest")),
            string.concat("digest of step ", vm.toString(index + 1))
        );

        vm.prank(relayer);
        (bool ok,) = address(account).call{gas: vm.parseJsonUint(json, string.concat(path, ".gas"))}(
            vm.parseJsonBytes(json, string.concat(path, ".calldata"))
        );
        assertTrue(ok, string.concat("submitting step ", vm.toString(index + 1)));
    }

    function _contractDigest(bytes4 handlerSelector, Call memory call) private view returns (bytes32) {
        Blox.MetaTxParams memory params = account.createMetaTxParams(
            address(account), handlerSelector, Blox.TxAction.SIGN_META_REQUEST_AND_APPROVE, 1 hours, 0, signer
        );
        params.deadline = deadline;
        return account.generateUnsignedMetaTransactionForNew(
            signer,
            call.target,
            0,
            call.gasLimit,
            call.operationType,
            call.executionSelector,
            call.executionParams,
            params
        ).message;
    }
}
