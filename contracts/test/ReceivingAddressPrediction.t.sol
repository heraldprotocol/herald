// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Test} from "forge-std/Test.sol";
import {ReceivingAddressFactory} from "../src/ReceivingAddressFactory.sol";

contract ReceivingAddressPredictionTest is Test {
    string constant FIXTURES = "../packages/core/tests/fixtures/receiving-addresses/predictions.json";

    function test_predictsEverySharedFixtureReceivingAddress() public {
        string memory json = vm.readFile(FIXTURES);
        address factory = vm.parseJsonAddress(json, ".factory");
        deployCodeTo("ReceivingAddressFactory.sol:ReceivingAddressFactory", abi.encode(makeAddr("relayer")), factory);

        uint256 count;
        for (; vm.keyExistsJson(json, _case(count)); count++) {
            string memory path = _case(count);
            assertEq(
                ReceivingAddressFactory(factory)
                    .predict(
                        vm.parseJsonAddress(json, string.concat(path, ".signer")),
                        vm.parseJsonUint(json, string.concat(path, ".agentNumber"))
                    ),
                vm.parseJsonAddress(json, string.concat(path, ".receivingAddress"))
            );
        }
        assertEq(count, 6);
    }

    function _case(uint256 index) private pure returns (string memory) {
        return string.concat(".cases[", vm.toString(index), "]");
    }
}
