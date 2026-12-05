<?php

declare(strict_types=1);

use SebastianBergmann\CodeCoverage\CodeCoverage;

if ($argc !== 3) {
    fwrite(STDERR, "Usage: php_coverage_summary.php COVERAGE_PHP OUTPUT_JSON\n");
    exit(2);
}

require '/srv/pim/vendor/autoload.php';

$coverage = require $argv[1];
if (!$coverage instanceof CodeCoverage || !$coverage->collectsBranchAndPathCoverage()) {
    throw new RuntimeException('PHP coverage did not collect branch and path data');
}

$report = $coverage->getReport();
$summary = [
    'lines' => [
        'total' => $report->numberOfExecutableLines(),
        'covered' => $report->numberOfExecutedLines(),
    ],
    'branches' => [
        'total' => $report->numberOfExecutableBranches(),
        'covered' => $report->numberOfExecutedBranches(),
    ],
    'functions' => [
        'total' => $report->numberOfFunctionsAndMethods(),
        'covered' => $report->numberOfTestedFunctionsAndMethods(),
    ],
];

$encoded = json_encode($summary, JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR);
if (file_put_contents($argv[2], $encoded . "\n") === false) {
    throw new RuntimeException('Could not write PHP coverage summary');
}
