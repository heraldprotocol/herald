// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Test} from "forge-std/Test.sol";
import {IBasicAccount} from "../src/IBasicAccount.sol";
import {ReceivingAddressFactory} from "../src/ReceivingAddressFactory.sol";

contract ReceivingAddressFactoryTest is Test {
    uint256 constant FORK_BLOCK = 67_261_000;

    address relayer = makeAddr("relayer");
    address signer = makeAddr("signer");
    ReceivingAddressFactory factory;

    function setUp() public {
        vm.createSelectFork(vm.envOr("BASE_SEPOLIA_RPC_URL", string("https://sepolia.base.org")), FORK_BLOCK);
        factory = new ReceivingAddressFactory(relayer);
    }

    function test_deploysAtThePredictedAddress() public {
        address predicted = factory.predict(signer, 0);

        address deployed = factory.deploy(signer, 0);

        assertEq(deployed, predicted);
        assertGt(predicted.code.length, 0);
    }

    function test_deployedReceivingAddressHasTheFixedRoles() public {
        IBasicAccount account = IBasicAccount(factory.deploy(signer, 0));

        assertEq(account.owner(), signer);
        assertEq(account.getRecovery(), signer);
        address[] memory broadcasters = account.getBroadcasters();
        assertEq(broadcasters.length, 1);
        assertEq(broadcasters[0], relayer);
        assertEq(account.getTimeLockPeriodSec(), 86_400);
    }

    function test_anyCallerDeploysTheSameReceivingAddress() public {
        address predicted = factory.predict(signer, 2);

        vm.prank(makeAddr("stranger"));
        IBasicAccount account = IBasicAccount(factory.deploy(signer, 2));

        assertEq(address(account), predicted);
        assertEq(account.owner(), signer);
        assertEq(account.getRecovery(), signer);
        address[] memory broadcasters = account.getBroadcasters();
        assertEq(broadcasters.length, 1);
        assertEq(broadcasters[0], relayer);
        assertEq(account.getTimeLockPeriodSec(), 86_400);
    }

    function test_eachAgentIndexGetsItsOwnAddress() public {
        assertNotEq(factory.predict(signer, 0), factory.predict(signer, 1));
        assertNotEq(factory.predict(signer, 0), factory.predict(makeAddr("other signer"), 0));
    }

    function test_deployingTheSameReceivingAddressTwiceRevertsCheaply() public {
        address receivingAddress = factory.deploy(signer, 0);

        vm.expectRevert(abi.encodeWithSelector(ReceivingAddressFactory.AlreadyDeployed.selector, receivingAddress));
        factory.deploy{gas: 100_000}(signer, 0);
    }

    function test_deployFitsUnderTheTransactionGasCap() public {
        uint256 intrinsicGasUpperBound = 21_000 + 68 * 16;

        address account = factory.deploy{gas: 2 ** 24 - intrinsicGasUpperBound}(signer, 0);

        assertEq(IBasicAccount(account).owner(), signer);
    }
}
