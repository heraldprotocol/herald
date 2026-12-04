// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

interface IBasicAccount {
    function initialize(
        address initialOwner,
        address broadcaster,
        address recovery,
        uint256 timeLockPeriodSec,
        address eventForwarder
    ) external;

    function owner() external view returns (address);

    function getBroadcasters() external view returns (address[] memory);

    function getRecovery() external view returns (address);

    function getTimeLockPeriodSec() external view returns (uint256);
}
