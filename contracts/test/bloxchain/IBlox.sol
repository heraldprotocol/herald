// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

library Blox {
    enum TxStatus {
        UNDEFINED,
        PENDING,
        EXECUTING,
        PROCESSING_PAYMENT,
        CANCELLED,
        COMPLETED,
        FAILED
    }

    enum TxAction {
        EXECUTE_TIME_DELAY_REQUEST,
        EXECUTE_TIME_DELAY_APPROVE,
        EXECUTE_TIME_DELAY_CANCEL,
        SIGN_META_REQUEST_AND_APPROVE,
        SIGN_META_APPROVE,
        SIGN_META_CANCEL,
        EXECUTE_META_REQUEST_AND_APPROVE,
        EXECUTE_META_APPROVE,
        EXECUTE_META_CANCEL
    }

    enum GuardConfigActionType {
        ADD_TARGET_TO_WHITELIST,
        REMOVE_TARGET_FROM_WHITELIST,
        REGISTER_FUNCTION,
        UNREGISTER_FUNCTION
    }

    enum RoleConfigActionType {
        CREATE_ROLE,
        REMOVE_ROLE,
        ADD_WALLET,
        REVOKE_WALLET,
        ADD_FUNCTION_TO_ROLE,
        REMOVE_FUNCTION_FROM_ROLE
    }

    struct TxParams {
        address requester;
        address target;
        uint256 value;
        uint256 gasLimit;
        bytes32 operationType;
        bytes4 executionSelector;
        bytes executionParams;
    }

    struct PaymentDetails {
        address recipient;
        uint256 nativeTokenAmount;
        address erc20TokenAddress;
        uint256 erc20TokenAmount;
    }

    struct TxRecord {
        uint256 txId;
        uint256 releaseTime;
        TxStatus status;
        TxParams params;
        bytes32 message;
        bytes32 resultHash;
        PaymentDetails payment;
    }

    struct MetaTxParams {
        uint256 chainId;
        uint256 nonce;
        address handlerContract;
        bytes4 handlerSelector;
        TxAction action;
        uint256 deadline;
        uint256 maxGasPrice;
        address signer;
    }

    struct MetaTransaction {
        TxRecord txRecord;
        MetaTxParams params;
        bytes32 message;
        bytes signature;
        bytes data;
    }

    struct GuardConfigAction {
        GuardConfigActionType actionType;
        bytes data;
    }

    struct RoleConfigAction {
        RoleConfigActionType actionType;
        bytes data;
    }

    struct FunctionPermission {
        bytes4 functionSelector;
        uint16 grantedActionsBitmap;
        bytes4[] handlerForSelectors;
    }

    bytes32 constant OWNER_ROLE = keccak256("OWNER_ROLE");
    bytes32 constant BROADCASTER_ROLE = keccak256("BROADCASTER_ROLE");
    bytes32 constant CONTROLLER_CONFIG_BATCH = keccak256("CONTROLLER_CONFIG_BATCH");
    bytes32 constant ROLE_CONFIG_BATCH = keccak256("ROLE_CONFIG_BATCH");
    bytes4 constant GUARD_CONFIG_BATCH_EXECUTE_SELECTOR = bytes4(keccak256("executeGuardConfigBatch((uint8,bytes)[])"));
    bytes4 constant ROLE_CONFIG_BATCH_EXECUTE_SELECTOR = bytes4(keccak256("executeRoleConfigBatch((uint8,bytes)[])"));
}

interface IBlox {
    function createMetaTxParams(
        address handlerContract,
        bytes4 handlerSelector,
        Blox.TxAction action,
        uint256 deadline,
        uint256 maxGasPrice,
        address signer
    ) external view returns (Blox.MetaTxParams memory);

    function generateUnsignedMetaTransactionForNew(
        address requester,
        address target,
        uint256 value,
        uint256 gasLimit,
        bytes32 operationType,
        bytes4 executionSelector,
        bytes memory executionParams,
        Blox.MetaTxParams memory metaTxParams
    ) external view returns (Blox.MetaTransaction memory);

    function guardConfigBatchRequestAndApprove(Blox.MetaTransaction memory metaTx) external returns (uint256);

    function roleConfigBatchRequestAndApprove(Blox.MetaTransaction memory metaTx) external returns (uint256);

    function requestAndApproveExecution(Blox.MetaTransaction memory metaTx) external returns (uint256);
}
