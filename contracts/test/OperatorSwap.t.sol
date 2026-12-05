// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Operator} from "../src/Operator.sol";
import {ReceivingAddressTest} from "./ReceivingAddressTest.sol";

contract OperatorSwapTest is ReceivingAddressTest {
    uint256 constant BASE = 8453;
    uint256 constant QUOTE_BLOCK = 65_987_487;
    address constant BASE_USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address constant UNIVERSAL_ROUTER = 0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40;
    uint8 constant SWAP = 2;
    string constant FIXTURES = "../packages/core/tests/fixtures/trading-api/";

    Operator operator;
    address recipient;
    uint256 amountIn;
    uint256 quotedOutput;
    uint256 quotedMinimum;
    address routeTarget;
    bytes routeData;

    function setUp() public {
        vm.createSelectFork(vm.envOr("BASE_RPC_URL", string("https://mainnet.base.org")), QUOTE_BLOCK);
        stablecoin = BASE_USDC;
        _deployAccount();
        operator = new Operator();
        _setUpAccount(address(operator));

        string memory quote = vm.readFile(string.concat(FIXTURES, "quote-classic-base-usdc-eth.json"));
        recipient = vm.parseJsonAddress(quote, ".response.body.quote.output.recipient");
        amountIn = vm.parseUint(vm.parseJsonString(quote, ".response.body.quote.input.amount"));
        quotedOutput = vm.parseUint(vm.parseJsonString(quote, ".response.body.quote.output.amount"));
        quotedMinimum = vm.parseUint(vm.parseJsonString(quote, ".response.body.quote.output.minimumAmount"));

        string memory swap = vm.readFile(string.concat(FIXTURES, "swap-classic-base-usdc-eth.json"));
        routeTarget = vm.parseJsonAddress(swap, ".response.body.swap.to");
        routeData = vm.parseJsonBytes(swap, ".response.body.swap.data");

        deal(BASE_USDC, address(account), amountIn);
    }

    function test_swapPaysTheRecipientAtLeastTheSignedMinimumAndLeavesNothingBehind() public {
        Operator.Withdrawal memory withdrawal = _withdrawal(quotedMinimum);
        bytes memory signature = _sign(withdrawal);
        bytes32 withdrawalHash = operator.hashWithdrawal(withdrawal);
        uint256 before = recipient.balance;

        vm.expectEmit(address(operator));
        emit Operator.TransferRan(withdrawalHash, 0, address(account), amountIn);
        vm.prank(relayer);
        operator.run(withdrawal, 0, abi.encode(routeTarget, routeData), signature);

        assertGe(recipient.balance - before, quotedMinimum);
        assertEq(IERC20(BASE_USDC).balanceOf(address(account)), 0);
        assertEq(IERC20(BASE_USDC).balanceOf(address(operator)), 0);
        assertEq(IERC20(BASE_USDC).balanceOf(UNIVERSAL_ROUTER), 0);
        assertEq(address(operator).balance, 0);
    }

    function test_refusesASwapThatPaysLessThanTheSignedMinimumPrice() public {
        Operator.Withdrawal memory withdrawal = _withdrawal(quotedOutput * 2);
        bytes memory signature = _sign(withdrawal);
        uint256 before = recipient.balance;

        vm.expectPartialRevert(Operator.BelowMinPrice.selector);
        operator.run(withdrawal, 0, abi.encode(routeTarget, routeData), signature);

        assertEq(recipient.balance, before);
        assertEq(IERC20(BASE_USDC).balanceOf(address(account)), amountIn);
    }

    function test_refusesARouteToATargetOtherThanThePinnedUniversalRouter() public {
        Operator.Withdrawal memory withdrawal = _withdrawal(quotedMinimum);
        bytes memory signature = _sign(withdrawal);
        address unpinned = makeAddr("unpinned router");

        vm.expectRevert(abi.encodeWithSelector(Operator.UnpinnedTarget.selector, unpinned));
        operator.run(withdrawal, 0, abi.encode(unpinned, routeData), signature);

        assertEq(IERC20(BASE_USDC).balanceOf(address(account)), amountIn);
    }

    function _withdrawal(uint256 minPrice) private view returns (Operator.Withdrawal memory) {
        Operator.Transfer[] memory transfers = new Operator.Transfer[](1);
        transfers[0] =
            Operator.Transfer({chainId: BASE, kind: SWAP, token: BASE_USDC, maxAmount: amountIn, minPrice: minPrice});
        return Operator.Withdrawal({
            account: address(account),
            nonce: 1,
            deadline: block.timestamp + 30 minutes,
            destinationChainId: BASE,
            destinationToken: address(0),
            recipient: recipient,
            transfers: transfers
        });
    }

    function _sign(Operator.Withdrawal memory withdrawal) private view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, operator.hashWithdrawal(withdrawal));
        return abi.encodePacked(r, s, v);
    }
}
