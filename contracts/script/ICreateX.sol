// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

interface ICreateX {
    function deployCreate2(bytes32 salt, bytes memory initCode) external payable returns (address);

    function computeCreate2Address(bytes32 salt, bytes32 initCodeHash) external view returns (address);
}
