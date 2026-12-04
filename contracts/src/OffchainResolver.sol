// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {ERC165} from "@openzeppelin/contracts/utils/introspection/ERC165.sol";
import {IExtendedResolver} from "./IExtendedResolver.sol";

contract OffchainResolver is IExtendedResolver, ERC165, Ownable {
    string public url;
    mapping(address signer => bool) public signers;

    event UrlChanged(string url);
    event SignersAdded(address[] signers);
    event SignersRemoved(address[] signers);

    error OffchainLookup(address sender, string[] urls, bytes callData, bytes4 callbackFunction, bytes extraData);
    error UnknownSigner(address signer);
    error AnswerExpired(uint64 expires);

    constructor(address owner, string memory url_, address[] memory signers_) Ownable(owner) {
        url = url_;
        emit UrlChanged(url_);
        _setSigners(signers_, true);
        emit SignersAdded(signers_);
    }

    function setUrl(string calldata url_) external onlyOwner {
        url = url_;
        emit UrlChanged(url_);
    }

    function addSigners(address[] calldata signers_) external onlyOwner {
        _setSigners(signers_, true);
        emit SignersAdded(signers_);
    }

    function removeSigners(address[] calldata signers_) external onlyOwner {
        _setSigners(signers_, false);
        emit SignersRemoved(signers_);
    }

    function resolve(bytes calldata name, bytes calldata data) external view returns (bytes memory) {
        bytes memory callData = abi.encodeCall(IExtendedResolver.resolve, (name, data));
        string[] memory urls = new string[](1);
        urls[0] = url;
        revert OffchainLookup(address(this), urls, callData, this.resolveWithProof.selector, callData);
    }

    function resolveWithProof(bytes calldata response, bytes calldata extraData)
        external
        view
        returns (bytes memory result)
    {
        uint64 expires;
        bytes memory signature;
        (result, expires, signature) = abi.decode(response, (bytes, uint64, bytes));
        if (expires < block.timestamp) revert AnswerExpired(expires);
        bytes32 hash =
            keccak256(abi.encodePacked(hex"1900", address(this), expires, keccak256(extraData), keccak256(result)));
        (address signer,,) = ECDSA.tryRecover(hash, signature);
        if (!signers[signer]) revert UnknownSigner(signer);
    }

    function supportsInterface(bytes4 interfaceId) public view override returns (bool) {
        return interfaceId == type(IExtendedResolver).interfaceId || super.supportsInterface(interfaceId);
    }

    function _setSigners(address[] memory signers_, bool trusted) private {
        for (uint256 i; i < signers_.length; i++) {
            signers[signers_[i]] = trusted;
        }
    }
}
