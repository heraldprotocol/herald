// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Operator} from "../src/Operator.sol";
import {ReceivingAddressTest} from "./ReceivingAddressTest.sol";

contract OperatorBridgeTest is ReceivingAddressTest {
    uint256 constant BASE = 8453;
    uint256 constant ARBITRUM = 42_161;
    uint256 constant QUOTE_BLOCK = 66_605_900;
    address constant BASE_USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address constant ARBITRUM_USDC = 0xaf88d065e77c8cC2239327C5EDb3A432268e5831;
    address constant SPOKE_POOL = 0x09aea4b2242abC8bb4BB78D537A67a245A7bEC64;
    uint8 constant BRIDGE = 0;
    string constant FIXTURES = "../packages/core/tests/fixtures/trading-api/";

    struct Deposit {
        address depositor;
        address recipient;
        address inputToken;
        address outputToken;
        uint256 inputAmount;
        uint256 outputAmount;
        uint256 destinationChainId;
        address exclusiveRelayer;
        uint32 quoteTimestamp;
        uint32 fillDeadline;
        uint32 exclusivityParameter;
        bytes message;
    }

    Operator operator;
    Deposit quoted;
    uint256 quotedMinimum;
    address routeTarget;
    bytes recorded;

    function setUp() public {
        vm.createSelectFork(vm.envOr("BASE_RPC_URL", string("https://mainnet.base.org")), QUOTE_BLOCK);
        stablecoin = BASE_USDC;
        _deployAccount();
        operator = new Operator();
        _setUpAccount(address(operator));

        string memory quote = vm.readFile(string.concat(FIXTURES, "quote-bridge-base-arbitrum-usdc.json"));
        quotedMinimum = vm.parseUint(vm.parseJsonString(quote, ".response.body.quote.output.minimumAmount"));

        string memory swap = vm.readFile(string.concat(FIXTURES, "swap-bridge-base-arbitrum-usdc.json"));
        routeTarget = vm.parseJsonAddress(swap, ".response.body.swap.to");
        bytes memory data = vm.parseJsonBytes(swap, ".response.body.swap.data");
        recorded = data;
        quoted = _decode(data);
        quoted.depositor = address(account);
        quoted.recipient = address(account);

        deal(BASE_USDC, address(account), quoted.inputAmount);
    }

    function test_bridgeDepositsToTheSameAccountOnTheDestinationChainAndLeavesNothingBehind() public {
        Operator.Withdrawal memory withdrawal = _withdrawal(_minPrice(quotedMinimum));
        bytes memory signature = _sign(withdrawal);
        bytes32 withdrawalHash = operator.hashWithdrawal(withdrawal);
        uint256 poolBefore = IERC20(BASE_USDC).balanceOf(SPOKE_POOL);

        vm.expectEmit(address(operator));
        emit Operator.TransferRan(withdrawalHash, 0, address(account), quoted.inputAmount);
        vm.prank(relayer);
        operator.run(withdrawal, 0, _route(routeTarget, quoted), signature);

        assertEq(IERC20(BASE_USDC).balanceOf(SPOKE_POOL) - poolBefore, quoted.inputAmount);
        assertEq(IERC20(BASE_USDC).balanceOf(address(account)), 0);
        assertEq(IERC20(BASE_USDC).balanceOf(address(operator)), 0);
        assertEq(IERC20(BASE_USDC).allowance(address(operator), SPOKE_POOL), 0);
    }

    function test_bridgeRunsTheTradingApiCalldataUnchangedApartFromTheAccount() public {
        bytes memory data = _withAccount(recorded);
        Operator.Withdrawal memory withdrawal = _withdrawal(_minPrice(quotedMinimum));
        uint256 poolBefore = IERC20(BASE_USDC).balanceOf(SPOKE_POOL);

        operator.run(withdrawal, 0, abi.encode(routeTarget, data), _sign(withdrawal));

        assertGt(data.length, 4 + 13 * 32);
        assertEq(IERC20(BASE_USDC).balanceOf(SPOKE_POOL) - poolBefore, quoted.inputAmount);
        assertEq(IERC20(BASE_USDC).balanceOf(address(account)), 0);
        assertEq(IERC20(BASE_USDC).balanceOf(address(operator)), 0);
    }

    function test_bridgeMovesOnlyTheDepositAndLeavesLaterFundsWithTheAccount() public {
        deal(BASE_USDC, address(account), quoted.inputAmount + 250_000);
        Operator.Withdrawal memory withdrawal = _withdrawal(_minPrice(quotedMinimum));

        operator.run(withdrawal, 0, _route(routeTarget, quoted), _sign(withdrawal));

        assertEq(IERC20(BASE_USDC).balanceOf(address(account)), 250_000);
        assertEq(IERC20(BASE_USDC).balanceOf(address(operator)), 0);
    }

    function test_refusesADepositToAnotherAddress() public {
        Deposit memory deposit = quoted;
        deposit.recipient = makeAddr("someone else");
        _expectRefusal(deposit, abi.encodeWithSelector(Operator.WrongBridgeRecipient.selector, deposit.recipient));
    }

    function test_refusesADepositThatRefundsAnotherAddress() public {
        Deposit memory deposit = quoted;
        deposit.depositor = makeAddr("someone else");
        _expectRefusal(deposit, abi.encodeWithSelector(Operator.WrongRefundAddress.selector, deposit.depositor));
    }

    function test_refusesADepositToAnotherChain() public {
        Deposit memory deposit = quoted;
        deposit.destinationChainId = 10;
        _expectRefusal(deposit, abi.encodeWithSelector(Operator.WrongBridgeDestination.selector, 10));
    }

    function test_refusesADepositThatDeliversAnotherToken() public {
        Deposit memory deposit = quoted;
        deposit.outputToken = makeAddr("other token");
        _expectRefusal(deposit, abi.encodeWithSelector(Operator.WrongBridgeToken.selector, deposit.outputToken));
    }

    function test_refusesADepositOfAnotherInputToken() public {
        Deposit memory deposit = quoted;
        deposit.inputToken = makeAddr("other token");
        _expectRefusal(deposit, abi.encodeWithSelector(Operator.WrongBridgeToken.selector, deposit.inputToken));
    }

    function test_refusesADepositThatDeliversLessThanTheSignedMinimumPrice() public {
        Deposit memory deposit = quoted;
        deposit.outputAmount = 1;
        uint256 minimum = _minimumFor(deposit.inputAmount, _minPrice(quotedMinimum));
        _expectRefusal(deposit, abi.encodeWithSelector(Operator.BelowMinPrice.selector, 1, minimum));
    }

    function test_refusesADepositOfMoreThanTheSignedMaxAmount() public {
        deal(BASE_USDC, address(account), quoted.inputAmount * 2);
        Deposit memory deposit = quoted;
        deposit.inputAmount = quoted.inputAmount + 1;
        _expectRefusal(
            deposit,
            abi.encodeWithSelector(Operator.BridgeAmountTooLarge.selector, deposit.inputAmount, quoted.inputAmount)
        );
    }

    function test_refusesADepositWithAMessage() public {
        Deposit memory deposit = quoted;
        deposit.message = hex"01";
        _expectRefusal(deposit, abi.encodeWithSelector(Operator.MalformedBridge.selector));
    }

    function test_refusesARouteToATargetOtherThanThePinnedSpokePool() public {
        address unpinned = makeAddr("unpinned pool");
        Operator.Withdrawal memory withdrawal = _withdrawal(_minPrice(quotedMinimum));
        bytes memory signature = _sign(withdrawal);

        vm.expectRevert(abi.encodeWithSelector(Operator.UnpinnedTarget.selector, unpinned));
        operator.run(withdrawal, 0, _route(unpinned, quoted), signature);

        assertEq(IERC20(BASE_USDC).balanceOf(address(account)), quoted.inputAmount);
    }

    function test_refusesCalldataThatIsNotADeposit() public {
        Operator.Withdrawal memory withdrawal = _withdrawal(_minPrice(quotedMinimum));
        bytes memory signature = _sign(withdrawal);
        bytes memory other = abi.encodeCall(IERC20.transfer, (makeAddr("thief"), quoted.inputAmount));

        vm.expectRevert(abi.encodeWithSelector(Operator.MalformedBridge.selector));
        operator.run(withdrawal, 0, abi.encode(routeTarget, other), signature);

        assertEq(IERC20(BASE_USDC).balanceOf(address(account)), quoted.inputAmount);
    }

    function _expectRefusal(Deposit memory deposit, bytes memory refusal) private {
        Operator.Withdrawal memory withdrawal = _withdrawal(_minPrice(quotedMinimum));
        bytes memory signature = _sign(withdrawal);
        uint256 before = IERC20(BASE_USDC).balanceOf(address(account));

        vm.expectRevert(refusal);
        operator.run(withdrawal, 0, _route(routeTarget, deposit), signature);

        assertEq(IERC20(BASE_USDC).balanceOf(address(account)), before);
    }

    function _minPrice(uint256 minimumOutput) private view returns (uint256) {
        return (minimumOutput * 99 / 100) * 1e6 / quoted.inputAmount;
    }

    function _minimumFor(uint256 amountIn, uint256 minPrice) private pure returns (uint256) {
        return (amountIn * minPrice + 1e6 - 1) / 1e6;
    }

    function _withdrawal(uint256 minPrice) private view returns (Operator.Withdrawal memory) {
        Operator.Transfer[] memory transfers = new Operator.Transfer[](2);
        transfers[0] = Operator.Transfer({
            chainId: BASE, kind: BRIDGE, token: BASE_USDC, maxAmount: quoted.inputAmount, minPrice: minPrice
        });
        transfers[1] = Operator.Transfer({
            chainId: ARBITRUM, kind: 1, token: ARBITRUM_USDC, maxAmount: quotedMinimum, minPrice: 0
        });
        return Operator.Withdrawal({
            account: address(account),
            nonce: 1,
            deadline: block.timestamp + 30 minutes,
            destinationChainId: ARBITRUM,
            destinationToken: ARBITRUM_USDC,
            recipient: address(0xBEEF),
            transfers: transfers
        });
    }

    function _route(address target, Deposit memory deposit) private pure returns (bytes memory) {
        bytes memory head = abi.encode(
            deposit.depositor,
            deposit.recipient,
            deposit.inputToken,
            deposit.outputToken,
            deposit.inputAmount,
            deposit.outputAmount
        );
        bytes memory tail = abi.encode(
            deposit.destinationChainId,
            deposit.exclusiveRelayer,
            deposit.quoteTimestamp,
            deposit.fillDeadline,
            deposit.exclusivityParameter,
            uint256(12 * 32),
            deposit.message.length
        );
        bytes memory message = deposit.message.length == 0 ? bytes("") : abi.encodePacked(bytes32(deposit.message));
        return abi.encode(target, abi.encodePacked(bytes4(0x7b939232), head, tail, message));
    }

    function _withAccount(bytes memory data) private view returns (bytes memory patched) {
        patched = bytes.concat(data);
        bytes32 word = bytes32(uint256(uint160(address(account))));
        for (uint256 i; i < 32; i++) {
            patched[4 + i] = word[i];
            patched[36 + i] = word[i];
        }
    }

    function _decode(bytes memory data) private pure returns (Deposit memory deposit) {
        bytes memory params = new bytes(data.length - 4);
        for (uint256 i; i < params.length; i++) {
            params[i] = data[i + 4];
        }
        (
            deposit.depositor,
            deposit.recipient,
            deposit.inputToken,
            deposit.outputToken,
            deposit.inputAmount,
            deposit.outputAmount
        ) = abi.decode(params, (address, address, address, address, uint256, uint256));
        bytes memory rest = new bytes(params.length - 6 * 32);
        for (uint256 i; i < rest.length; i++) {
            rest[i] = params[i + 6 * 32];
        }
        (
            deposit.destinationChainId,
            deposit.exclusiveRelayer,
            deposit.quoteTimestamp,
            deposit.fillDeadline,
            deposit.exclusivityParameter
        ) = abi.decode(rest, (uint256, address, uint32, uint32, uint32));
    }

    function _sign(Operator.Withdrawal memory withdrawal) private view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, operator.hashWithdrawal(withdrawal));
        return abi.encodePacked(r, s, v);
    }
}
