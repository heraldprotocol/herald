// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IBasicAccount} from "./IBasicAccount.sol";

contract ReceivingAddressFactory {
    address public constant TEMPLATE = 0xcD82b509a099B69e612eBC8c20bBe9f900b17402;
    uint256 public constant TIME_LOCK_PERIOD = 1 days;

    address public immutable relayer;

    event ReceivingAddressDeployed(address indexed signer, uint256 indexed agentIndex, address receivingAddress);

    error AlreadyDeployed(address receivingAddress);

    constructor(address relayer_) {
        relayer = relayer_;
    }

    function deploy(address signer, uint256 agentIndex) external returns (address receivingAddress) {
        bytes32 salt = _salt(signer, agentIndex);
        address predicted = Clones.predictDeterministicAddress(TEMPLATE, salt);
        if (predicted.code.length != 0) revert AlreadyDeployed(predicted);
        receivingAddress = Clones.cloneDeterministic(TEMPLATE, salt);
        IBasicAccount(receivingAddress).initialize(signer, relayer, signer, TIME_LOCK_PERIOD, address(0));
        emit ReceivingAddressDeployed(signer, agentIndex, receivingAddress);
    }

    function predict(address signer, uint256 agentIndex) external view returns (address) {
        return Clones.predictDeterministicAddress(TEMPLATE, _salt(signer, agentIndex));
    }

    function _salt(address signer, uint256 agentIndex) private pure returns (bytes32) {
        return keccak256(abi.encode(signer, agentIndex));
    }
}
