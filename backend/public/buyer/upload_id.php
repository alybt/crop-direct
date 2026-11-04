<?php
require_once __DIR__ . '/../init.php';

use App\Models\Document;

$user = require_role(['buyer'], '../');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action']) && $_POST['action'] === 'upload_document') {
    $docType = trim($_POST['document_type'] ?? '');
    $docNumber = trim($_POST['id_number'] ?? '');

    if (empty($docType)) {
        set_flash('error', "Please select a valid document type.");
    } else {
        $finalType = $docType . (!empty($docNumber) ? " (ID Ref: {$docNumber})" : '');

        Document::create([
            'user_id' => $user->id,
            'document_type' => $finalType,
            'status' => 'pending',
            'verified_at' => null,
        ]);

        $user->verification = 'pending';
        $user->save();
        $_SESSION['user_verification'] = 'pending';

        set_flash('success', "Your document '{$finalType}' has been submitted for admin verification review.");
        header("Location: verification_status.php");
        exit;
    }
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Bidder Upload ID & Verification Documents</title>
</head>
<body>
    <h1>Upload ID & Verification Documents</h1>
    <?php render_nav('../'); ?>

    <h2>Bidder Identity Verification</h2>
    <p>To ensure trust and safe agricultural trading, all bidders must submit a valid government ID or commercial registration.</p>

    <form method="POST" action="upload_id.php">
        <input type="hidden" name="action" value="upload_document">

        <fieldset>
            <legend><strong>Document Submission Form</strong></legend>

            <p>
                <label for="document_type">Document Type:*</label><br>
                <select id="document_type" name="document_type" required>
                    <option value="">-- Select Document Type --</option>
                    <option value="Philippine National ID (PhilSys)">Philippine National ID (PhilSys)</option>
                    <option value="Passport">Passport</option>
                    <option value="Driver's License">Driver's License</option>
                    <option value="DTI Business Name Registration">DTI Business Name Registration</option>
                    <option value="SEC Certificate of Registration">SEC Certificate of Registration</option>
                    <option value="BIR Form 2303 / Certificate of Registration">BIR Form 2303 (Tax Certificate)</option>
                    <option value="Barangay Clearance / ID">Barangay Clearance / ID</option>
                    <option value="Cooperative Development Authority (CDA) Registration">Cooperative Registration (CDA)</option>
                </select>
            </p>

            <p>
                <label for="id_number">Document / License / Reference Number:*</label><br>
                <input type="text" id="id_number" name="id_number" placeholder="e.g. D02-12-345678 or 1234-5678-9012" required>
            </p>

            <p>
                <label for="notes">Additional Remarks or Issuing Authority:</label><br>
                <textarea id="notes" name="notes" rows="3" cols="45" placeholder="e.g. Issued at LTO Quezon City, valid until 2028"></textarea>
            </p>

            <p>
                <button type="submit">Submit Document for Verification</button>
            </p>
        </fieldset>
    </form>

    <hr>
    <p>
        <a href="verification_status.php">View Current Verification Status</a> | 
        <a href="index.php">Return to Bidder Dashboard</a>
    </p>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Bidder Security</small></p>
</body>
</html>
