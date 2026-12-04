// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Test} from "forge-std/Test.sol";
import {IExtendedResolver} from "../src/IExtendedResolver.sol";
import {OffchainResolver} from "../src/OffchainResolver.sol";

abstract contract SignedAnswers is Test {
    string constant FIXTURES = "../packages/core/tests/fixtures/ens-gateway/answers.json";
    string constant URL = "https://relayer.test/ens/testnet/{sender}/{data}.json";

    string json;
    address owner = makeAddr("owner");
    address gatewaySigner;
    uint256 answeredAt;
    OffchainResolver resolver;

    function _setUpAnswers(address[] memory signers) internal {
        json = vm.readFile(FIXTURES);
        answeredAt = vm.parseJsonUint(json, ".now");
        address at = vm.parseJsonAddress(json, ".resolver");
        deployCodeTo("OffchainResolver.sol:OffchainResolver", abi.encode(owner, URL, signers), at);
        resolver = OffchainResolver(at);
        vm.warp(answeredAt);
    }

    function _only(address signer) internal pure returns (address[] memory signers) {
        signers = new address[](1);
        signers[0] = signer;
    }

    function _case(uint256 index) internal pure returns (string memory) {
        return string.concat(".cases[", vm.toString(index), "]");
    }

    function _bytes(string memory path, string memory field) internal view returns (bytes memory) {
        return vm.parseJsonBytes(json, string.concat(path, field));
    }

    function _fixtureSigner() internal view returns (address) {
        return vm.parseJsonAddress(vm.readFile(FIXTURES), ".signer");
    }
}

contract OffchainResolverTest is SignedAnswers {
    function setUp() public {
        gatewaySigner = _fixtureSigner();
        _setUpAnswers(_only(gatewaySigner));
    }

    function test_resolveSendsTheLookupToTheGateway() public {
        bytes memory name = hex"0777656174686572057868726c640365746800";
        bytes memory data = abi.encodeWithSignature("addr(bytes32,uint256)", bytes32(uint256(1)), uint256(2147568180));
        bytes memory callData = abi.encodeCall(IExtendedResolver.resolve, (name, data));
        string[] memory urls = new string[](1);
        urls[0] = URL;

        vm.expectRevert(
            abi.encodeWithSelector(
                OffchainResolver.OffchainLookup.selector,
                address(resolver),
                urls,
                callData,
                OffchainResolver.resolveWithProof.selector,
                callData
            )
        );
        resolver.resolve(name, data);
    }

    function test_resolvesEveryAnswerTheGatewaySigned() public view {
        uint256 count;
        for (; vm.keyExistsJson(json, _case(count)); count++) {
            string memory path = _case(count);
            bytes memory result = resolver.resolveWithProof(_bytes(path, ".response"), _bytes(path, ".request"));
            assertEq(
                abi.decode(result, (bytes)),
                _bytes(path, ".address"),
                vm.parseJsonString(json, string.concat(path, ".name"))
            );
        }
        assertEq(count, 4);
    }

    function test_resolvesAnAnswerAtItsExpiry() public {
        vm.warp(answeredAt + 300);

        resolver.resolveWithProof(_bytes(_case(0), ".response"), _bytes(_case(0), ".request"));
    }

    function test_refusesAnExpiredAnswer() public {
        vm.warp(answeredAt + 301);

        vm.expectRevert(abi.encodeWithSelector(OffchainResolver.AnswerExpired.selector, uint64(answeredAt + 300)));
        resolver.resolveWithProof(_bytes(_case(0), ".response"), _bytes(_case(0), ".request"));
    }

    function test_refusesAnAnswerChangedAfterSigning() public {
        (, uint64 expires, bytes memory signature) = abi.decode(_bytes(_case(0), ".response"), (bytes, uint64, bytes));
        bytes memory forged = abi.encode(abi.encode(abi.encodePacked(makeAddr("attacker"))), expires, signature);

        vm.expectPartialRevert(OffchainResolver.UnknownSigner.selector);
        resolver.resolveWithProof(forged, _bytes(_case(0), ".request"));
    }

    function test_refusesAnAnswerToAnotherRequest() public {
        vm.expectPartialRevert(OffchainResolver.UnknownSigner.selector);
        resolver.resolveWithProof(_bytes(_case(0), ".response"), _bytes(_case(1), ".request"));
    }

    function test_refusesAnAnswerSignedForAnotherResolver() public {
        OffchainResolver elsewhere = new OffchainResolver(owner, URL, _only(gatewaySigner));

        vm.expectPartialRevert(OffchainResolver.UnknownSigner.selector);
        elsewhere.resolveWithProof(_bytes(_case(0), ".response"), _bytes(_case(0), ".request"));
    }

    function test_ownerChangesTheGatewayUrl() public {
        string memory moved = "https://moved.test/ens/testnet/{sender}/{data}.json";

        vm.expectEmit(address(resolver));
        emit OffchainResolver.UrlChanged(moved);
        vm.prank(owner);
        resolver.setUrl(moved);

        assertEq(resolver.url(), moved);
    }

    function test_refusesAUrlChangeFromAnyoneButTheOwner() public {
        address stranger = makeAddr("stranger");

        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        vm.prank(stranger);
        resolver.setUrl("https://attacker.test/{sender}/{data}.json");
    }

    function test_ownerRotatesTheSigner() public {
        address next = makeAddr("next signer");

        vm.startPrank(owner);
        resolver.addSigners(_only(next));
        resolver.removeSigners(_only(gatewaySigner));
        vm.stopPrank();

        assertTrue(resolver.signers(next));
        assertFalse(resolver.signers(gatewaySigner));
        vm.expectRevert(abi.encodeWithSelector(OffchainResolver.UnknownSigner.selector, gatewaySigner));
        resolver.resolveWithProof(_bytes(_case(0), ".response"), _bytes(_case(0), ".request"));
    }

    function test_refusesAddingASignerFromAnyoneButTheOwner() public {
        address stranger = makeAddr("stranger");

        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        vm.prank(stranger);
        resolver.addSigners(_only(stranger));
    }

    function test_refusesRemovingASignerFromAnyoneButTheOwner() public {
        address stranger = makeAddr("stranger");

        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        vm.prank(stranger);
        resolver.removeSigners(_only(gatewaySigner));
    }

    function test_supportsTheExtendedResolverInterface() public view {
        assertTrue(resolver.supportsInterface(type(IExtendedResolver).interfaceId));
        assertTrue(resolver.supportsInterface(0x01ffc9a7));
        assertFalse(resolver.supportsInterface(0xffffffff));
    }
}

contract OffchainResolverOtherSignerTest is SignedAnswers {
    function setUp() public {
        gatewaySigner = _fixtureSigner();
        _setUpAnswers(_only(makeAddr("other signer")));
    }

    function test_refusesAnAnswerFromAnotherSigner() public {
        vm.expectRevert(abi.encodeWithSelector(OffchainResolver.UnknownSigner.selector, gatewaySigner));
        resolver.resolveWithProof(_bytes(_case(0), ".response"), _bytes(_case(0), ".request"));
    }
}
