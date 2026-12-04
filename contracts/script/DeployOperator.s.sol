// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Script, console} from "forge-std/Script.sol";
import {Operator} from "../src/Operator.sol";
import {ICreateX} from "./ICreateX.sol";

contract DeployOperator is Script {
    ICreateX constant CREATEX = ICreateX(0xba5Ed099633D3B313e4D5F7bdc1305d3c28ba5Ed);
    bytes32 constant SALT = 0x000000000000000000000000000000000000000000686572616c642d6f707631;

    function run() external returns (address operator) {
        bytes memory initCode = type(Operator).creationCode;
        address expected = CREATEX.computeCreate2Address(keccak256(abi.encode(SALT)), keccak256(initCode));
        console.log("operator address", expected);

        if (expected.code.length > 0) {
            console.log("already deployed");
            return expected;
        }

        vm.startBroadcast(vm.envUint("DEPLOYER_PRIVATE_KEY"));
        operator = CREATEX.deployCreate2(SALT, initCode);
        vm.stopBroadcast();

        require(operator == expected, "CreateX deployed to an unexpected address");
    }
}
