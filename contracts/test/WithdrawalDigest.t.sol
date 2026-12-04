// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Test} from "forge-std/Test.sol";
import {Operator} from "../src/Operator.sol";

contract WithdrawalDigestTest is Test {
    string constant FIXTURES = "../packages/core/tests/fixtures/withdrawals/digests.json";
    string constant TRANSFER_TYPE =
        "Transfer(uint256 chainId,uint8 kind,address token,uint256 maxAmount,uint256 minPrice)";

    function test_hashesEverySharedFixtureToItsDigest() public {
        string memory json = vm.readFile(FIXTURES);
        address operator = vm.parseJsonAddress(json, ".operator");
        deployCodeTo("Operator.sol:Operator", operator);

        uint256 count;
        for (; vm.keyExistsJson(json, _case(count)); count++) {
            string memory path = _case(count);
            assertEq(
                Operator(operator).hashWithdrawal(_withdrawal(json, string.concat(path, ".withdrawal"))),
                vm.parseJsonBytes32(json, string.concat(path, ".digest")),
                vm.parseJsonString(json, string.concat(path, ".name"))
            );
        }
        assertEq(count, 3);
    }

    function _case(uint256 index) private pure returns (string memory) {
        return string.concat(".cases[", vm.toString(index), "]");
    }

    function _withdrawal(string memory json, string memory path) private pure returns (Operator.Withdrawal memory) {
        return Operator.Withdrawal({
            account: vm.parseJsonAddress(json, string.concat(path, ".account")),
            nonce: vm.parseJsonUint(json, string.concat(path, ".nonce")),
            deadline: vm.parseJsonUint(json, string.concat(path, ".deadline")),
            destinationChainId: vm.parseJsonUint(json, string.concat(path, ".destinationChainId")),
            destinationToken: vm.parseJsonAddress(json, string.concat(path, ".destinationToken")),
            recipient: vm.parseJsonAddress(json, string.concat(path, ".recipient")),
            transfers: abi.decode(
                vm.parseJsonTypeArray(json, string.concat(path, ".transfers"), TRANSFER_TYPE), (Operator.Transfer[])
            )
        });
    }
}
