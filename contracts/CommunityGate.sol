// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @dev Minimal interface for reading balances. Deliberately generic: both ERC20
///      and ERC721 (NFT) tokens implement balanceOf(address) returns (uint256),
///      so this single interface works for gating on either token type without
///      the contract needing to know which standard it's dealing with.
interface IBalanceCheckable {
    function balanceOf(address owner) external view returns (uint256);
}

/// @title CommunityGate
/// @notice On-chain registry + access check for token-gated communities. A creator
///         registers a community gated either by an external ERC20/ERC721 token,
///         OR by native BOT itself (holding a minimum BOT balance). Anyone can
///         then check whether a given wallet qualifies for access.
///         This contract answers "does this wallet qualify?" - it does NOT and
///         cannot store the actual invite link or gated content, since blockchain
///         data is public. That lives in an off-chain backend that checks this
///         contract before releasing anything (see api/join.js).
contract CommunityGate {
    /// @dev address(0) is used as the sentinel meaning "gate by native BOT balance"
    ///      rather than an external token contract. This makes native BOT a
    ///      first-class gating option, not just an afterthought bolted onto the
    ///      external-token path - a community can be tied to BOT Chain itself,
    ///      not only to tokens deployed on it.
    address public constant NATIVE_BOT = address(0);

    struct Community {
        address creator;
        address token; // NATIVE_BOT (address(0)) for native BOT, or an ERC20/ERC721 contract
        uint256 minBalance; // threshold: wei for native BOT, raw units for ERC20 (respect decimals), raw count for NFTs
        bool active;
        bool registered; // distinguishes "never registered" from "registered with token == NATIVE_BOT"
    }

    mapping(bytes32 => Community) public communities;

    event CommunityRegistered(bytes32 indexed communityId, address indexed creator, address token, uint256 minBalance);
    event ThresholdUpdated(bytes32 indexed communityId, uint256 newMinBalance);
    event CommunityDeactivated(bytes32 indexed communityId);

    modifier onlyCreator(bytes32 communityId) {
        require(communities[communityId].creator == msg.sender, "Not the community creator");
        _;
    }

    /// @notice Register a new gated community.
    /// @param communityId A unique identifier, typically keccak256 of a slug chosen off-chain.
    /// @param token The ERC20 or ERC721 contract address that gates access, OR
    ///        NATIVE_BOT (address(0)) to gate by native BOT balance instead.
    /// @param minBalance Minimum balance required. For native BOT, this is in wei.
    ///        For ERC20, this is in the token's smallest unit (respect its decimals).
    ///        For NFTs, this is a raw count of tokens owned.
    function registerCommunity(bytes32 communityId, address token, uint256 minBalance) external {
        require(!communities[communityId].registered, "Community ID already registered");
        require(minBalance > 0, "Minimum balance must be greater than zero");

        communities[communityId] =
            Community({creator: msg.sender, token: token, minBalance: minBalance, active: true, registered: true});
        emit CommunityRegistered(communityId, msg.sender, token, minBalance);
    }

    /// @notice Update the required minimum balance. Only the original creator can do this.
    function updateThreshold(bytes32 communityId, uint256 newMinBalance) external onlyCreator(communityId) {
        require(newMinBalance > 0, "Minimum balance must be greater than zero");
        communities[communityId].minBalance = newMinBalance;
        emit ThresholdUpdated(communityId, newMinBalance);
    }

    /// @notice Deactivate a community so it no longer grants access to anyone new.
    function deactivateCommunity(bytes32 communityId) external onlyCreator(communityId) {
        communities[communityId].active = false;
        emit CommunityDeactivated(communityId);
    }

    /// @notice Check whether a given wallet currently qualifies for access to a community.
    ///         This is a LIVE check against the current balance (native BOT or the
    ///         gating token) - access can change over time if the wallet's holdings
    ///         change (this is deliberate: access should reflect current, not
    ///         historical, ownership).
    function checkAccess(bytes32 communityId, address wallet) external view returns (bool) {
        Community memory community = communities[communityId];
        if (!community.registered || !community.active) {
            return false;
        }

        uint256 balance =
            community.token == NATIVE_BOT ? wallet.balance : IBalanceCheckable(community.token).balanceOf(wallet);

        return balance >= community.minBalance;
    }
}