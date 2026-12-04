// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Operator} from "../src/Operator.sol";
import {Blox, IBlox} from "./bloxchain/IBlox.sol";
import {ReceivingAddressTest} from "./ReceivingAddressTest.sol";

contract AccountSetupTest is ReceivingAddressTest {
    Operator operator;

    function setUp() public {
        _forkAndDeployAccount();
        operator = new Operator();
    }

    function test_threeSetupMetaTransactionsApproveTheOperatorForTheMaximum() public {
        _setUpAccount(address(operator));

        assertEq(IERC20(USDC).allowance(address(account), address(operator)), type(uint256).max);
    }

    function test_setupCannotBeSubmittedByAnyoneButTheRelayer() public {
        Blox.MetaTransaction memory guardBatch =
            _signed(IBlox.guardConfigBatchRequestAndApprove.selector, _guardBatch());

        vm.prank(makeAddr("stranger"));
        vm.expectRevert();
        account.guardConfigBatchRequestAndApprove(guardBatch);
    }
}
