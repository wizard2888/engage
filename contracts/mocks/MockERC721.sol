// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";

/// @dev Test-only mock NFT. Not part of the deployed product.
contract MockERC721 is ERC721 {
    uint256 private _nextId;

    constructor() ERC721("Mock NFT", "MNFT") {}

    function mint(address to) external {
        _safeMint(to, _nextId);
        _nextId++;
    }
}
