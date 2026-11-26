<?php
require_once __DIR__ . '/../init.php';

use App\Models\Crop;
use App\Models\Cycle;
use App\Models\CycleCalculator;

$user = require_role(['manager'], '../');

// Get or create the focused Mango Tree crop
$mangoCrop = Crop::firstOrCreate(['crop_name' => 'Mango Tree']);

// Handle Form Submission
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action']) && $_POST['action'] === 'create_cycle') {
    $treeCount = !empty($_POST['tree_count']) ? (int)$_POST['tree_count'] : null;
    $status = trim($_POST['status'] ?? 'active');
    $dateFrom = !empty($_POST['date_from']) ? $_POST['date_from'] : date('Y-m-d');
    $dateTo = !empty($_POST['date_to']) ? $_POST['date_to'] : date('Y-m-d', strtotime('+120 days'));
    $expectedYield = !empty($_POST['expected_yield_kg']) ? (float)$_POST['expected_yield_kg'] : null;

    if (!$treeCount || $treeCount < 1) {
        set_flash('error', "Please enter a valid number of mango trees (minimum 1 tree).");
    } elseif (!$expectedYield || $expectedYield < 1) {
        set_flash('error', "Please enter the expected harvest yield in kilograms.");
    } elseif (strtotime($dateTo) < strtotime($dateFrom)) {
        set_flash('error', "Target harvest date cannot be earlier than cycle start date.");
    } else {
        // Create the Cycle for Mango Tree without upfront profit/puhunan requirement
        $cycle = Cycle::create([
            'crop_id' => $mangoCrop->id,
            'farmer_id' => $user->id,
            'tree_count' => $treeCount,
            'total_puhunan' => 0.00,
            'status' => $status,
            'target_profit' => 0.00,
            'date_from' => $dateFrom,
            'date_to' => $dateTo,
        ]);

        // Create the Cycle Calculator record with expected yield
        CycleCalculator::create([
            'cycle_id' => $cycle->id,
            'desired_profit' => 0.00,
            'expected_yield_kg' => $expectedYield,
            'target_selling_price_per_kg' => null,
            'projected_roi_percentage' => 0.00,
            'created_at' => now(),
        ]);

        set_flash('success', "Mango Tree Farming Cycle #{$cycle->id} ({$treeCount} trees, {$expectedYield} kg expected yield) created successfully! Track expenses as they occur, and set desired profit when nearing harvest.");
        header("Location: cycle_details.php?id={$cycle->id}");
        exit;
    }
}

$defaultDateFrom = date('Y-m-d');
$defaultDateTo = date('Y-m-d', strtotime('+120 days'));
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CropDirect - Add Mango Tree Farming Cycle</title>
    <style>
        /* Page Header Navigation */
        .page-navigation-links {
            margin-bottom: 20px;
            display: flex;
            gap: 12px;
            align-items: center;
        }
        .page-navigation-links a {
            color: #0B3C49;
            text-decoration: none;
            font-weight: 600;
            font-size: 0.9rem;
            transition: color 0.2s;
        }
        .page-navigation-links a:hover {
            color: #FF7A3D;
        }

        /* Streamlined Workflow Card */
        .notice-card {
            background-color: #CFEFE9;
            border-left: 5px solid #1B998B;
            border-radius: 8px;
            padding: 16px 20px;
            margin-bottom: 24px;
            box-shadow: 0 2px 8px rgba(11, 60, 73, 0.05);
        }
        .notice-card h4 {
            color: #0B3C49;
            margin-bottom: 6px;
            font-size: 1.05rem;
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .notice-card ul {
            margin-left: 20px;
            color: #1E2A2E;
            font-size: 0.875rem;
            line-height: 1.5;
        }

        /* Wizard Step Progress Tracker */
        .wizard-progress {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 30px;
            position: relative;
            max-width: 800px;
        }
        .wizard-progress::before {
            content: '';
            position: absolute;
            top: 50%;
            left: 0;
            right: 0;
            height: 4px;
            background-color: rgba(11, 60, 73, 0.15);
            transform: translateY(-50%);
            z-index: 1;
        }
        .wizard-progress-bar {
            position: absolute;
            top: 50%;
            left: 0;
            height: 4px;
            background-color: #1B998B;
            transform: translateY(-50%);
            z-index: 1;
            transition: width 0.3s ease;
            width: 0%;
        }
        .step-node {
            position: relative;
            z-index: 2;
            display: flex;
            flex-direction: column;
            align-items: center;
            cursor: pointer;
        }
        .step-circle {
            width: 40px;
            height: 40px;
            border-radius: 50%;
            background-color: #FFFFFF;
            border: 3px solid rgba(11, 60, 73, 0.2);
            color: #0B3C49;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 700;
            font-size: 0.95rem;
            transition: all 0.3s ease;
        }
        .step-node.active .step-circle {
            background-color: #FFB627;
            border-color: #0B3C49;
            color: #0B3C49;
            box-shadow: 0 0 0 4px rgba(255, 182, 39, 0.3);
        }
        .step-node.completed .step-circle {
            background-color: #1B998B;
            border-color: #1B998B;
            color: #FFFFFF;
        }
        .step-label {
            margin-top: 8px;
            font-size: 0.8rem;
            font-weight: 600;
            color: rgba(30, 42, 46, 0.6);
            text-align: center;
        }
        .step-node.active .step-label {
            color: #0B3C49;
            font-weight: 700;
        }
        .step-node.completed .step-label {
            color: #1B998B;
        }

        /* Wizard Cards */
        .wizard-step-card {
            display: none;
        }
        .wizard-step-card.active {
            display: block;
            animation: fadeIn 0.3s ease-in-out;
        }
        @keyframes fadeIn {
            from { opacity: 0; transform: translateY(6px); }
            to { opacity: 1; transform: translateY(0); }
        }

        /* Form Controls */
        .form-group {
            margin-bottom: 20px;
        }
        .form-group label {
            display: block;
            font-weight: 600;
            color: #0B3C49;
            margin-bottom: 6px;
            font-size: 0.95rem;
        }
        .form-control {
            width: 100%;
            max-width: 480px;
            padding: 10px 14px;
            border: 1px solid rgba(11, 60, 73, 0.25);
            border-radius: 6px;
            font-size: 0.95rem;
            color: #1E2A2E;
            background-color: #FFFFFF;
            transition: border-color 0.2s, box-shadow 0.2s;
        }
        .form-control:focus {
            outline: none;
            border-color: #1B998B;
            box-shadow: 0 0 0 3px rgba(27, 153, 139, 0.15);
        }
        .form-control[readonly] {
            background-color: rgba(27, 153, 139, 0.12);
            font-weight: 700;
            color: #0B3C49;
            border-color: rgba(27, 153, 139, 0.3);
        }
        .help-text {
            font-size: 0.825rem;
            color: rgba(30, 42, 46, 0.75);
            margin-top: 5px;
            display: block;
        }
        .preset-buttons {
            display: flex;
            gap: 8px;
            flex-wrap: wrap;
            margin-top: 6px;
        }
        .btn-preset {
            background-color: #FFFFFF;
            border: 1px solid #1B998B;
            color: #0B3C49;
            padding: 6px 12px;
            border-radius: 6px;
            font-size: 0.825rem;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.2s ease;
        }
        .btn-preset:hover {
            background-color: #1B998B;
            color: #FFFFFF;
        }
        .duration-box {
            display: inline-block;
            background-color: #FFFFFF;
            padding: 8px 16px;
            border-radius: 6px;
            border: 1px solid rgba(27, 153, 139, 0.3);
            margin-top: 6px;
        }
        .yield-input-group {
            display: flex;
            gap: 10px;
            align-items: center;
            flex-wrap: wrap;
        }
        .estimate-msg {
            background-color: rgba(27, 153, 139, 0.15);
            color: #0B3C49;
            padding: 10px 14px;
            border-radius: 6px;
            font-weight: 600;
            font-size: 0.875rem;
            margin-top: 10px;
            border: 1px solid rgba(27, 153, 139, 0.3);
        }

        /* Wizard Footer Controls */
        .wizard-actions {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-top: 24px;
            padding-top: 18px;
            border-top: 1px solid rgba(27, 153, 139, 0.2);
        }
        .btn-secondary-action {
            background-color: #FFFFFF;
            border: 1px solid #0B3C49;
            color: #0B3C49;
            padding: 10px 20px;
            border-radius: 6px;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.2s ease;
        }
        .btn-secondary-action:hover {
            background-color: #0B3C49;
            color: #FFFFFF;
        }
        .summary-box {
            background: #FFFFFF;
            padding: 16px;
            border-radius: 8px;
            border-left: 4px solid #FFB627;
            margin-top: 16px;
        }
        .summary-box p {
            margin-bottom: 6px;
            font-size: 0.9rem;
        }
    </style>
</head>
<body>
    <?php render_nav('../'); ?>

    <div class="dashboard-header">
        <h1>Add Farming Cycle: Mango Tree</h1>
        <p class="subtitle">Plan &amp; Initialize a Mango Tree Production Cycle</p>
    </div>

    <div class="page-navigation-links">
        <a href="index.php">&larr; Back to Seller Dashboard</a>
        <span style="color: rgba(30, 42, 46, 0.4);">|</span>
        <a href="cycles.php">View All Farming Cycles</a>
    </div>

    <!-- Notice Box -->
    <div class="notice-card">
        <h4><span>💡</span> Streamlined Workflow Notice</h4>
        <ul>
            <li><strong>Crop Variety:</strong> Focused on Mango Tree production.</li>
            <li><strong>Expenses:</strong> Operational expenses are logged separately under <a href="log_puhunan.php" style="color:#0B3C49; font-weight:700;">Log Puhunan</a>.</li>
            <li><strong>Desired Profit &amp; Pricing:</strong> Set when nearing harvest or during marketplace listing.</li>
        </ul>
    </div>

    <!-- Wizard Step Indicator -->
    <div class="wizard-progress">
        <div class="wizard-progress-bar" id="wizardProgressBar"></div>
        <div class="step-node active" id="node-1" onclick="goToStep(1)">
            <div class="step-circle">1</div>
            <span class="step-label">Crop &amp; Trees</span>
        </div>
        <div class="step-node" id="node-2" onclick="goToStep(2)">
            <div class="step-circle">2</div>
            <span class="step-label">Status</span>
        </div>
        <div class="step-node" id="node-3" onclick="goToStep(3)">
            <div class="step-circle">3</div>
            <span class="step-label">Timeline</span>
        </div>
        <div class="step-node" id="node-4" onclick="goToStep(4)">
            <div class="step-circle">4</div>
            <span class="step-label">Yield &amp; Finish</span>
        </div>
    </div>

    <!-- Form -->
    <form method="POST" action="add_cycle.php" id="cycleForm">
        <input type="hidden" name="action" value="create_cycle">

        <!-- STEP 1: Addition of New Cycle -->
        <div class="card wizard-step-card active" id="step-1">
            <h3>Step 1: Addition of New Cycle (Mango Tree)</h3>
            <div class="form-group">
                <label>Focused Crop:</label>
                <input type="text" class="form-control" value="🥭 Mango Tree" readonly>
                <input type="hidden" name="crop_id" value="<?= $mangoCrop->id; ?>">
            </div>

            <div class="form-group">
                <label for="tree_count">How many trees are there?*</label>
                <input type="number" class="form-control" id="tree_count" name="tree_count" min="1" step="1" placeholder="e.g. 50, 100, 200 trees" value="<?= htmlspecialchars((string)($_POST['tree_count'] ?? ''), ENT_QUOTES, 'UTF-8'); ?>" required>
                <small class="help-text">Enter the total number of fruit-bearing mango trees managed in this cycle block/orchard.</small>
            </div>

            <div class="wizard-actions">
                <a href="cycles.php" class="btn-text">Cancel</a>
                <button type="button" class="btn-primary" onclick="nextStep(2)">Next: Select Status &rarr;</button>
            </div>
        </div>

        <!-- STEP 2: Status -->
        <div class="card wizard-step-card" id="step-2">
            <h3>Step 2: Cycle Status</h3>
            <div class="form-group">
                <label for="status">Select Current Status:*</label>
                <select id="status" name="status" class="form-control" required>
                    <option value="active" <?= (($_POST['status'] ?? 'active') === 'active') ? 'selected' : ''; ?>>Active (Flowering / Fruit Development / Spraying in Progress)</option>
                    <option value="planned" <?= (($_POST['status'] ?? '') === 'planned') ? 'selected' : ''; ?>>Planned (Pre-flower Induction / Upcoming Season)</option>
                </select>
            </div>

            <div class="wizard-actions">
                <button type="button" class="btn-secondary-action" onclick="goToStep(1)">&larr; Back</button>
                <button type="button" class="btn-primary" onclick="nextStep(3)">Next: Production Timeline &rarr;</button>
            </div>
        </div>

        <!-- STEP 3: Dates & Timeline -->
        <div class="card wizard-step-card" id="step-3">
            <h3>Step 3: Dates &amp; Production Timeline</h3>
            <div class="form-group">
                <label for="date_from">Cycle Start Date (Flower Induction / Flowering):*</label>
                <input type="date" class="form-control" id="date_from" name="date_from" value="<?= htmlspecialchars($_POST['date_from'] ?? $defaultDateFrom, ENT_QUOTES, 'UTF-8'); ?>" required>
            </div>

            <div class="form-group">
                <label for="date_to">Projected Harvest Date:*</label>
                <input type="date" class="form-control" id="date_to" name="date_to" value="<?= htmlspecialchars($_POST['date_to'] ?? $defaultDateTo, ENT_QUOTES, 'UTF-8'); ?>" required>
            </div>

            <div class="form-group">
                <label>Mango Season Presets:</label>
                <div class="preset-buttons">
                    <button type="button" class="btn-preset" onclick="setPresetDays(110)">110 Days (Early Season)</button>
                    <button type="button" class="btn-preset" onclick="setPresetDays(120)">120 Days (Carabao Mango Standard)</button>
                    <button type="button" class="btn-preset" onclick="setPresetDays(130)">130 Days (Extended Maturation)</button>
                </div>
            </div>

            <div class="form-group">
                <label>Calculated Production Duration:</label>
                <div class="duration-box">
                    <span id="duration_display" style="font-weight: 700; color: #1B998B;">120 days (~17.1 weeks)</span>
                </div>
            </div>

            <div class="wizard-actions">
                <button type="button" class="btn-secondary-action" onclick="goToStep(2)">&larr; Back</button>
                <button type="button" class="btn-primary" onclick="nextStep(4)">Next: Expected Yield &rarr;</button>
            </div>
        </div>

        <!-- STEP 4: Expected Harvest & Confirmation -->
        <div class="card wizard-step-card" id="step-4">
            <h3>Step 4: Expected Harvest &amp; Final Review</h3>
            <div class="form-group">
                <label for="expected_yield_kg">Expected Harvest Yield (Kilograms):*</label>
                <div class="yield-input-group">
                    <input type="number" class="form-control" id="expected_yield_kg" name="expected_yield_kg" step="0.01" min="1" placeholder="e.g. 10000.00" value="<?= htmlspecialchars((string)($_POST['expected_yield_kg'] ?? ''), ENT_QUOTES, 'UTF-8'); ?>" required style="flex-grow:1;">
                    <button type="button" class="btn-sm secondary" onclick="autoEstimateYield()">Auto-Estimate from Tree Count</button>
                </div>
                <small class="help-text">Average mature Carabao mango tree yields 100 to 150 kg. Clicking Auto-Estimate uses ~120 kg/tree based on your tree count.</small>
            </div>
            <div id="yield_estimate_display" class="estimate-msg" style="display: none;"></div>

            <!-- Summary Box -->
            <div class="summary-box">
                <h4 style="color: #0B3C49; margin-bottom: 8px;">📋 Cycle Summary Overview</h4>
                <p><strong>Trees:</strong> <span id="sum_trees">0</span> trees</p>
                <p><strong>Status:</strong> <span id="sum_status">Active</span></p>
                <p><strong>Duration:</strong> <span id="sum_from">-</span> to <span id="sum_to">-</span> (<span id="sum_duration">120 days</span>)</p>
                <p><strong>Est. Yield:</strong> <span id="sum_yield">0</span> kg</p>
            </div>

            <div class="wizard-actions">
                <button type="button" class="btn-secondary-action" onclick="goToStep(3)">&larr; Back</button>
                <button type="submit" class="btn-primary" style="padding: 12px 28px; font-size: 1rem;">
                    + Create Mango Tree Cycle &rarr;
                </button>
            </div>
        </div>
    </form>

    <footer class="site-footer">
        <p><small>&copy; <?= date('Y'); ?> CropDirect Mango Producer Hub - Orchard Operations Management</small></p>
    </footer>

    <script>
        let currentStep = 1;
        const totalSteps = 4;

        function updateWizardUI() {
            // Update cards
            for (let i = 1; i <= totalSteps; i++) {
                const card = document.getElementById(`step-${i}`);
                const node = document.getElementById(`node-${i}`);
                if (i === currentStep) {
                    card.classList.add('active');
                    node.classList.add('active');
                    node.classList.remove('completed');
                } else if (i < currentStep) {
                    card.classList.remove('active');
                    node.classList.remove('active');
                    node.classList.add('completed');
                } else {
                    card.classList.remove('active');
                    node.classList.remove('active', 'completed');
                }
            }

            // Update Progress Line Width
            const progressPct = ((currentStep - 1) / (totalSteps - 1)) * 100;
            document.getElementById('wizardProgressBar').style.width = `${progressPct}%`;

            // If Step 4, update summary
            if (currentStep === 4) {
                updateSummary();
            }
        }

        function validateStep(step) {
            if (step === 1) {
                const trees = parseInt(document.getElementById('tree_count').value) || 0;
                if (trees < 1) {
                    alert("Please enter a valid number of trees (minimum 1).");
                    document.getElementById('tree_count').focus();
                    return false;
                }
            }
            if (step === 3) {
                const fromVal = document.getElementById('date_from').value;
                const toVal = document.getElementById('date_to').value;
                if (!fromVal || !toVal) {
                    alert("Please select both start and projected harvest dates.");
                    return false;
                }
                if (new Date(toVal) < new Date(fromVal)) {
                    alert("Harvest date cannot be earlier than start date.");
                    return false;
                }
            }
            return true;
        }

        function nextStep(targetStep) {
            if (validateStep(currentStep)) {
                currentStep = targetStep;
                updateWizardUI();
            }
        }

        function goToStep(targetStep) {
            // Allow stepping back anytime; step forward only if validated
            if (targetStep < currentStep) {
                currentStep = targetStep;
                updateWizardUI();
            } else if (targetStep > currentStep) {
                if (validateStep(currentStep)) {
                    currentStep = targetStep;
                    updateWizardUI();
                }
            }
        }

        function updateSummary() {
            document.getElementById('sum_trees').textContent = document.getElementById('tree_count').value || '0';
            const statusSelect = document.getElementById('status');
            document.getElementById('sum_status').textContent = statusSelect.options[statusSelect.selectedIndex].text;
            document.getElementById('sum_from').textContent = document.getElementById('date_from').value;
            document.getElementById('sum_to').textContent = document.getElementById('date_to').value;
            document.getElementById('sum_duration').textContent = document.getElementById('duration_display').textContent;
            document.getElementById('sum_yield').textContent = document.getElementById('expected_yield_kg').value || '0';
        }

        function updateDuration() {
            const fromVal = document.getElementById('date_from').value;
            const toVal = document.getElementById('date_to').value;
            const display = document.getElementById('duration_display');

            if (fromVal && toVal) {
                const date1 = new Date(fromVal);
                const date2 = new Date(toVal);
                const diffTime = date2 - date1;
                const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

                if (diffDays < 0) {
                    display.textContent = "Invalid (End date before start date)";
                    display.style.color = "#F25C78";
                } else {
                    const weeks = (diffDays / 7).toFixed(1);
                    display.textContent = diffDays + " days (~" + weeks + " weeks)";
                    display.style.color = "#1B998B";
                }
            }
        }

        function setPresetDays(days) {
            const fromInput = document.getElementById('date_from');
            let baseDate = new Date();
            if (fromInput.value) {
                baseDate = new Date(fromInput.value);
            }
            baseDate.setDate(baseDate.getDate() + days);
            const yyyy = baseDate.getFullYear();
            const mm = String(baseDate.getMonth() + 1).padStart(2, '0');
            const dd = String(baseDate.getDate()).padStart(2, '0');
            document.getElementById('date_to').value = `${yyyy}-${mm}-${dd}`;
            updateDuration();
        }

        function autoEstimateYield() {
            const trees = parseInt(document.getElementById('tree_count').value) || 0;
            if (trees <= 0) {
                alert("Please enter the number of trees first.");
                return;
            }
            const estimatedKg = trees * 120; // 120 kg per tree average
            document.getElementById('expected_yield_kg').value = estimatedKg.toFixed(2);
            const info = document.getElementById('yield_estimate_display');
            info.style.display = 'block';
            info.textContent = `Estimated yield for ${trees} mango trees at ~120 kg/tree: ${estimatedKg.toLocaleString()} kg`;
            updateSummary();
        }

        document.getElementById('tree_count').addEventListener('input', function() {
            const trees = parseInt(this.value) || 0;
            const info = document.getElementById('yield_estimate_display');
            if (trees > 0) {
                const est = trees * 120;
                info.style.display = 'block';
                info.textContent = `Suggested estimate for ${trees} trees (~120 kg/tree): ${est.toLocaleString()} kg (click button to apply)`;
            } else {
                info.style.display = 'none';
            }
        });

        document.getElementById('date_from').addEventListener('change', updateDuration);
        document.getElementById('date_to').addEventListener('change', updateDuration);

        // Run on load
        updateDuration();
        updateWizardUI();
    </script>
    </main></div>
</body>
</html>
