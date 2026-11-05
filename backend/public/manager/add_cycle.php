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
    <title>CropDirect - Add Mango Tree Farming Cycle</title>
</head>
<body>
    <h1>Add Farming Cycle: Mango Tree</h1>
    <?php render_nav('../'); ?>

    <p>
        <a href="index.php">&larr; Back to Seller Dashboard</a> | 
        <a href="cycles.php">View All Farming Cycles</a>
    </p>

    <h2>Plan &amp; Initialize a Mango Tree Production Cycle</h2>
    <p>
        This production module is tailored for <strong>Mango Tree</strong> farming. 
        Simply enter your tree count, cycle timeline, and expected harvest.
    </p>

    <div style="background-color: #ebf8fa; border-left: 4px solid #319795; padding: 12px; margin-bottom: 20px;">
        <strong>Streamlined Workflow Notice:</strong>
        <ul style="margin: 6px 0 0 18px; padding: 0;">
            <li><strong>Crop Variety:</strong> Focused on Mango Tree production.</li>
            <li><strong>Expenses:</strong> Operational expenses (flower inducers, fruit bagging, fertilizer, labor) are logged separately as they occur under <a href="log_puhunan.php">Log Puhunan</a>.</li>
            <li><strong>Desired Profit &amp; Pricing:</strong> Desired profit is requested when the cycle is near its end or when creating marketplace listings based on actual harvest.</li>
        </ul>
    </div>

    <form method="POST" action="add_cycle.php" id="cycleForm">
        <input type="hidden" name="action" value="create_cycle">

        <!-- 1. Addition of new Cycle -->
        <fieldset>
            <legend><strong>1. Addition of New Cycle (Mango Tree)</strong></legend>
            <p>
                <label><strong>Focused Crop:</strong></label><br>
                <input type="text" value="🥭 Mango Tree" readonly style="background-color: #f0f0f0; font-weight: bold; padding: 4px 8px;">
                <input type="hidden" name="crop_id" value="<?= $mangoCrop->id; ?>">
            </p>
            <p>
                <label for="tree_count"><strong>How many trees are there?*</strong></label><br>
                <input type="number" id="tree_count" name="tree_count" min="1" step="1" placeholder="e.g. 50, 100, 200 trees" value="<?= htmlspecialchars((string)($_POST['tree_count'] ?? ''), ENT_QUOTES, 'UTF-8'); ?>" required style="font-size: 1.1em; padding: 4px;">
                <br>
                <small>Enter the total number of fruit-bearing mango trees managed in this cycle block/orchard.</small>
            </p>
        </fieldset>

        <br>

        <!-- 2. Status -->
        <fieldset>
            <legend><strong>2. Status</strong></legend>
            <p>
                <label for="status"><strong>Cycle Status:*</strong></label><br>
                <select id="status" name="status" required style="font-size: 1em; padding: 4px;">
                    <option value="active" <?= (($_POST['status'] ?? 'active') === 'active') ? 'selected' : ''; ?>>Active (Flowering / Fruit Development / Spraying in Progress)</option>
                    <option value="planned" <?= (($_POST['status'] ?? '') === 'planned') ? 'selected' : ''; ?>>Planned (Pre-flower Induction / Upcoming Season)</option>
                </select>
            </p>
        </fieldset>

        <br>

        <!-- 3. Dates -->
        <fieldset>
            <legend><strong>3. Dates &amp; Production Timeline</strong></legend>
            <p>
                <label for="date_from"><strong>Cycle Start Date (Flower Induction / Flowering):*</strong></label><br>
                <input type="date" id="date_from" name="date_from" value="<?= htmlspecialchars($_POST['date_from'] ?? $defaultDateFrom, ENT_QUOTES, 'UTF-8'); ?>" required>
            </p>
            <p>
                <label for="date_to"><strong>Projected Harvest Date:*</strong></label><br>
                <input type="date" id="date_to" name="date_to" value="<?= htmlspecialchars($_POST['date_to'] ?? $defaultDateTo, ENT_QUOTES, 'UTF-8'); ?>" required>
            </p>
            <p>
                <strong>Mango Season Presets:</strong>
                <button type="button" onclick="setPresetDays(110)">110 Days (Early Season)</button>
                <button type="button" onclick="setPresetDays(120)">120 Days (Carabao Mango Standard)</button>
                <button type="button" onclick="setPresetDays(130)">130 Days (Extended Maturation)</button>
            </p>
            <p>
                <strong>Calculated Production Duration:</strong> 
                <span id="duration_display" style="font-weight: bold; color: #2d6a4f;">120 days (~17.1 weeks)</span>
            </p>
        </fieldset>

        <br>

        <!-- 4. Expected Harvest -->
        <fieldset>
            <legend><strong>4. Expected Harvest</strong></legend>
            <p>
                <label for="expected_yield_kg"><strong>Expected Harvest Yield (Kilograms):*</strong></label><br>
                <input type="number" id="expected_yield_kg" name="expected_yield_kg" step="0.01" min="1" placeholder="e.g. 10000.00" value="<?= htmlspecialchars((string)($_POST['expected_yield_kg'] ?? ''), ENT_QUOTES, 'UTF-8'); ?>" required style="font-size: 1.1em; padding: 4px;">
                <button type="button" onclick="autoEstimateYield()">Auto-Estimate from Tree Count</button>
                <br>
                <small>Average mature Carabao mango tree yields 100 to 150 kg. Clicking Auto-Estimate uses ~120 kg/tree based on your tree count.</small>
            </p>
            <p id="yield_estimate_display" style="color: #2b6cb0; font-weight: bold; display: none;"></p>
        </fieldset>

        <br>

        <p>
            <button type="submit" style="padding: 10px 24px; font-size: 1.1em; font-weight: bold; cursor: pointer; background-color: #2f855a; color: white; border: none; border-radius: 4px;">
                + Create Mango Tree Cycle &rarr;
            </button>
            &nbsp;
            <a href="cycles.php">Cancel and Return to Cycles</a>
        </p>
    </form>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Mango Producer Hub - Orchard Operations Management</small></p>

    <script>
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
                    display.style.color = "red";
                } else {
                    const weeks = (diffDays / 7).toFixed(1);
                    display.textContent = diffDays + " days (~" + weeks + " weeks)";
                    display.style.color = "#2d6a4f";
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
                document.getElementById('tree_count').focus();
                return;
            }
            const estimatedKg = trees * 120; // 120 kg per tree average
            document.getElementById('expected_yield_kg').value = estimatedKg.toFixed(2);
            const info = document.getElementById('yield_estimate_display');
            info.style.display = 'block';
            info.textContent = `Estimated yield for ${trees} mango trees at ~120 kg/tree: ${estimatedKg.toLocaleString()} kg`;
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

        // Run once on load
        updateDuration();
    </script>
</body>
</html>
