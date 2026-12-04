// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Script, console} from "forge-std/Script.sol";
import {ReceivingAddressFactory} from "../src/ReceivingAddressFactory.sol";

interface ICreateX {
    function deployCreate2(bytes32 salt, bytes memory initCode) external payable returns (address);

    function computeCreate2Address(bytes32 salt, bytes32 initCodeHash) external view returns (address);
}

contract DeployFactory is Script {
    ICreateX constant CREATEX = ICreateX(0xba5Ed099633D3B313e4D5F7bdc1305d3c28ba5Ed);
    bytes32 constant SALT = 0x000000000000000000000000000000000000000000686572616c642d72637631;

    function run() external returns (address factory) {
        address relayer = vm.envAddress("RELAYER_ADDRESS");
        bytes memory initCode = abi.encodePacked(type(ReceivingAddressFactory).creationCode, abi.encode(relayer));
        address expected = CREATEX.computeCreate2Address(keccak256(abi.encode(SALT)), keccak256(initCode));
        console.log("factory address", expected);

        if (expected.code.length > 0) {
            console.log("already deployed");
            return expected;
        }

        vm.startBroadcast(vm.envUint("DEPLOYER_PRIVATE_KEY"));
        factory = CREATEX.deployCreate2(SALT, initCode);
        vm.stopBroadcast();

        require(factory == expected, "CreateX deployed to an unexpected address");
        require(ReceivingAddressFactory(factory).relayer() == relayer, "factory has the wrong relayer");
    }
}
