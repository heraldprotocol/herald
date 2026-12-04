// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Script, console} from "forge-std/Script.sol";
import {OffchainResolver} from "../src/OffchainResolver.sol";
import {ICreateX} from "./ICreateX.sol";

contract DeployOffchainResolver is Script {
    ICreateX constant CREATEX = ICreateX(0xba5Ed099633D3B313e4D5F7bdc1305d3c28ba5Ed);
    bytes32 constant SALT = 0x000000000000000000000000000000000000000000686572616c642d656e7331;

    function run() external returns (address resolver) {
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address[] memory signers = new address[](1);
        signers[0] = vm.envAddress("ENS_GATEWAY_SIGNER_ADDRESS");
        bytes memory initCode = abi.encodePacked(
            type(OffchainResolver).creationCode,
            abi.encode(vm.addr(deployerKey), vm.envString("ENS_GATEWAY_URL"), signers)
        );
        address expected = CREATEX.computeCreate2Address(keccak256(abi.encode(SALT)), keccak256(initCode));
        console.log("resolver address", expected);

        if (expected.code.length > 0) {
            console.log("already deployed");
            return expected;
        }

        vm.startBroadcast(deployerKey);
        resolver = CREATEX.deployCreate2(SALT, initCode);
        vm.stopBroadcast();

        require(resolver == expected, "CreateX deployed to an unexpected address");
    }
}
