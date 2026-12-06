// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20Minimal {
    function transfer(address to, uint256 value) external returns (bool);
    function transferFrom(address from, address to, uint256 value) external returns (bool);
    function decimals() external view returns (uint8);
}

/**
 * @title UsdGRailEscrow
 * @notice Institutional B2B PIX-to-USDG milestone escrow for Arbitrum & Robinhood Chain.
 *         Integrates Paxos Global Dollar (USDG, 6 decimals):
 *         - Arbitrum One USDG:     0x004B506865409877C9fA29bfb1ebA929984B9bbC
 *         - Arbitrum Sepolia USDG: 0xFFC95faa3d63Cde504a05B567C600B78C0b41892
 */
contract UsdGRailEscrow {
    enum InvoiceStatus {
        NONE,
        FUNDED,
        RELEASED,
        REFUNDED
    }

    struct Invoice {
        address payer;
        address recipient;
        uint256 netAmount;
        uint256 feeAmount;
        uint64 deadline;
        bytes32 pixEndToEndHash;
        bytes32 fulfillmentProofHash;
        InvoiceStatus status;
    }

    error ZeroAddress();
    error InvalidAmount();
    error InvalidDeadline();
    error FeeTooHigh();
    error Unauthorized();
    error InvalidStatus();
    error DeadlineNotReached();
    error DuplicatePixReference();
    error ReentrancyLocked();
    error SafeTransferFailed();

    event InvoiceFunded(
        uint256 indexed invoiceId,
        address indexed payer,
        address indexed recipient,
        uint256 netAmount,
        uint256 feeAmount,
        bytes32 pixEndToEndHash,
        uint64 deadline
    );
    event InvoiceReleased(
        uint256 indexed invoiceId,
        address indexed recipient,
        uint256 netAmount,
        bytes32 fulfillmentProofHash
    );
    event InvoiceRefunded(uint256 indexed invoiceId, address indexed payer, uint256 totalReturned);
    event TreasuryUpdated(address indexed treasury, uint16 feeBps);

    uint16 public constant MAX_FEE_BPS = 50; // 0.50% hard cap
    uint256 public constant BPS_DENOMINATOR = 10_000;

    IERC20Minimal public immutable usdg;
    address public owner;
    address public treasury;
    uint16 public feeBps;
    uint256 public nextInvoiceId = 1;
    uint256 private _locked = 1;

    mapping(uint256 => Invoice) public invoices;
    mapping(bytes32 => bool) public usedPixRefs;

    modifier nonReentrant() {
        if (_locked != 1) revert ReentrancyLocked();
        _locked = 2;
        _;
        _locked = 1;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    constructor(address _usdg, address _treasury, uint16 _feeBps) {
        if (_usdg == address(0) || _treasury == address(0)) revert ZeroAddress();
        if (_feeBps > MAX_FEE_BPS) revert FeeTooHigh();
        usdg = IERC20Minimal(_usdg);
        owner = msg.sender;
        treasury = _treasury;
        feeBps = _feeBps;
    }

    function setTreasury(address _treasury, uint16 _feeBps) external onlyOwner {
        if (_treasury == address(0)) revert ZeroAddress();
        if (_feeBps > MAX_FEE_BPS) revert FeeTooHigh();
        treasury = _treasury;
        feeBps = _feeBps;
        emit TreasuryUpdated(_treasury, _feeBps);
    }

    function createAndFundInvoice(
        bytes32 pixEndToEndHash,
        address recipient,
        uint256 grossUsdgAmount,
        uint64 deadline
    ) external nonReentrant returns (uint256 invoiceId) {
        if (recipient == address(0)) revert ZeroAddress();
        if (grossUsdgAmount == 0) revert InvalidAmount();
        if (deadline <= block.timestamp) revert InvalidDeadline();
        if (pixEndToEndHash == bytes32(0) || usedPixRefs[pixEndToEndHash]) revert DuplicatePixReference();

        uint256 feeAmount = (grossUsdgAmount * feeBps) / BPS_DENOMINATOR;
        uint256 netAmount = grossUsdgAmount - feeAmount;

        usedPixRefs[pixEndToEndHash] = true;
        invoiceId = nextInvoiceId++;

        invoices[invoiceId] = Invoice({
            payer: msg.sender,
            recipient: recipient,
            netAmount: netAmount,
            feeAmount: feeAmount,
            deadline: deadline,
            pixEndToEndHash: pixEndToEndHash,
            fulfillmentProofHash: bytes32(0),
            status: InvoiceStatus.FUNDED
        });

        _safeTransferFrom(address(usdg), msg.sender, address(this), grossUsdgAmount);

        emit InvoiceFunded(
            invoiceId,
            msg.sender,
            recipient,
            netAmount,
            feeAmount,
            pixEndToEndHash,
            deadline
        );
    }

    function releaseInvoice(uint256 invoiceId, bytes32 fulfillmentProofHash) external nonReentrant {
        Invoice storage inv = invoices[invoiceId];
        if (inv.status != InvoiceStatus.FUNDED) revert InvalidStatus();
        if (msg.sender != inv.payer && msg.sender != owner) revert Unauthorized();

        inv.status = InvoiceStatus.RELEASED;
        inv.fulfillmentProofHash = fulfillmentProofHash;

        _safeTransfer(address(usdg), inv.recipient, inv.netAmount);
        if (inv.feeAmount > 0) {
            _safeTransfer(address(usdg), treasury, inv.feeAmount);
        }

        emit InvoiceReleased(invoiceId, inv.recipient, inv.netAmount, fulfillmentProofHash);
    }

    function refundExpired(uint256 invoiceId) external nonReentrant {
        Invoice storage inv = invoices[invoiceId];
        if (inv.status != InvoiceStatus.FUNDED) revert InvalidStatus();
        if (block.timestamp < inv.deadline) revert DeadlineNotReached();
        if (msg.sender != inv.payer && msg.sender != owner) revert Unauthorized();

        uint256 total = inv.netAmount + inv.feeAmount;
        inv.status = InvoiceStatus.REFUNDED;

        _safeTransfer(address(usdg), inv.payer, total);
        emit InvoiceRefunded(invoiceId, inv.payer, total);
    }

    function _safeTransfer(address token, address to, uint256 value) internal {
        (bool ok, bytes memory data) = token.call(abi.encodeWithSelector(IERC20Minimal.transfer.selector, to, value));
        if (!ok || (data.length > 0 && !abi.decode(data, (bool)))) revert SafeTransferFailed();
    }

    function _safeTransferFrom(address token, address from, address to, uint256 value) internal {
        (bool ok, bytes memory data) = token.call(
            abi.encodeWithSelector(IERC20Minimal.transferFrom.selector, from, to, value)
        );
        if (!ok || (data.length > 0 && !abi.decode(data, (bool)))) revert SafeTransferFailed();
    }
}
