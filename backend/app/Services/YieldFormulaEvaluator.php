<?php

namespace App\Services;

use InvalidArgumentException;

class YieldFormulaEvaluator
{
    private const SUPPORTED_VARIABLES = [
        'age_years',
        'tree_count',
        'bearing_count',
        'bearing_ratio',
        'survival_ratio',
        'area_hectares',
        'plants_per_hectare',
        'avg_yield_per_plant_kg',
        'avg_yield_per_tree_kg',
        'yield_reference_avg_per_plant_kg',
        'yield_reference_avg_per_plant_year_kg',
        'yield_reference_avg_per_plant_cycle_kg',
        'yield_reference_avg_per_hectare_kg',
        'yield_reference_min_per_plant_kg',
        'yield_reference_max_per_plant_kg',
        'yield_reference_min_per_plant_year_kg',
        'yield_reference_max_per_plant_year_kg',
        'yield_reference_min_per_plant_cycle_kg',
        'yield_reference_max_per_plant_cycle_kg',
        'yield_reference_min_per_hectare_kg',
        'yield_reference_max_per_hectare_kg',
        'avg_harvest_weight_per_unit_kg',
        'avg_canopy_diameter_m',
        'standard_canopy_diameter_m',
        'base_yield_per_tree_kg',
        'nuts_per_tree',
        'copra_conversion_factor',
        'standard_yield_kg_per_ha',
        'expected_yield_kg_per_ha',
        'management_multiplier',
        'weather_multiplier',
        'loss_multiplier',
        'expected_yield_kg',
        'canopy_factor',
    ];

    private const VARIABLE_ALIASES = [
        'expected' => 'expected_yield_kg',
        'canopy' => 'canopy_factor',
        'weather' => 'weather_multiplier',
        'management' => 'management_multiplier',
    ];

    /** @var list<string> */
    private array $tokens = [];

    /** @var array<string, bool> */
    private array $allowedVariables = [];

    private int $position = 0;

    /** @param array<string, mixed> $variables */
    public function evaluate(string $expression, array $variables): float
    {
        $program = $this->parse($expression);
        $scope = $variables;
        $result = null;

        foreach ($program['statements'] as $statement) {
            $result = $this->evaluateNode($statement['expression'], $scope);
            if ($statement['type'] === 'assignment') {
                $scope[$statement['name']] = $result;
            }
        }

        if ($result === null) {
            throw new InvalidArgumentException('Formula does not produce a result.');
        }

        return $result;
    }

    public function validate(string $expression): void
    {
        $this->parse($expression);
    }

    /** @return array<string, mixed> */
    private function parse(string $expression): array
    {
        if (trim($expression) === '' || strlen($expression) > 512) {
            throw new InvalidArgumentException('Formula must contain 1 to 512 characters.');
        }

        $rawStatements = preg_split('/[;\r\n]+/', trim($expression), -1, PREG_SPLIT_NO_EMPTY);
        if (! is_array($rawStatements) || count($rawStatements) === 0 || count($rawStatements) > 20) {
            throw new InvalidArgumentException('Formula must contain 1 to 20 lines.');
        }

        $knownVariables = array_fill_keys(
            [...self::SUPPORTED_VARIABLES, ...array_keys(self::VARIABLE_ALIASES)],
            true,
        );
        $statements = [];
        foreach ($rawStatements as $statement) {
            $statement = trim($statement);
            if (preg_match('/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/', $statement, $assignment) === 1) {
                $name = $assignment[1];
                if (isset($knownVariables[$name])) {
                    throw new InvalidArgumentException("Formula cannot overwrite input variable '{$name}'.");
                }

                $statements[] = [
                    'type' => 'assignment',
                    'name' => $name,
                    'expression' => $this->parseArithmetic($assignment[2], $knownVariables),
                ];
                $knownVariables[$name] = true;

                continue;
            }

            if (count($rawStatements) !== 1) {
                throw new InvalidArgumentException('Each line in a multi-step formula must assign a variable.');
            }

            $statements[] = [
                'type' => 'expression',
                'expression' => $this->parseArithmetic($statement, $knownVariables),
            ];
        }

        return ['statements' => $statements];
    }

    /**
     * @param  array<string, bool>  $knownVariables
     * @return array<string, mixed>
     */
    private function parseArithmetic(string $expression, array $knownVariables): array
    {
        $matches = preg_match_all(
            '/\s*(\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z0-9_]*|[+\-*\/^()])/u',
            $expression,
            $tokenMatches,
        );
        $compactExpression = preg_replace('/\s+/u', '', $expression);
        $this->tokens = $tokenMatches[1] ?? [];
        $this->allowedVariables = $knownVariables;
        $this->position = 0;

        if (
            $matches === false
            || ! is_string($compactExpression)
            || count($this->tokens) > 128
            || implode('', $this->tokens) !== $compactExpression
        ) {
            throw new InvalidArgumentException('Formula contains unsupported characters or is too complex.');
        }

        $tree = $this->parseExpression();
        if ($this->position !== count($this->tokens)) {
            throw new InvalidArgumentException('Formula has an unexpected value or operator.');
        }

        return $tree;
    }

    /** @return array<string, mixed> */
    private function parseExpression(): array
    {
        $node = $this->parseTerm();

        while ($this->matches('+') || $this->matches('-')) {
            $operator = $this->consume();
            $node = [
                'type' => 'binary',
                'operator' => $operator,
                'left' => $node,
                'right' => $this->parseTerm(),
            ];
        }

        return $node;
    }

    /** @return array<string, mixed> */
    private function parseTerm(): array
    {
        $node = $this->parseUnary();

        while ($this->matches('*') || $this->matches('/')) {
            $operator = $this->consume();
            $node = [
                'type' => 'binary',
                'operator' => $operator,
                'left' => $node,
                'right' => $this->parseUnary(),
            ];
        }

        return $node;
    }

    /** @return array<string, mixed> */
    private function parseUnary(): array
    {
        if ($this->matches('+') || $this->matches('-')) {
            return [
                'type' => 'unary',
                'operator' => $this->consume(),
                'operand' => $this->parseUnary(),
            ];
        }

        return $this->parsePower();
    }

    /** @return array<string, mixed> */
    private function parsePower(): array
    {
        $node = $this->parsePrimary();
        if ($this->matches('^')) {
            $node = [
                'type' => 'binary',
                'operator' => $this->consume(),
                'left' => $node,
                'right' => $this->parseUnary(),
            ];
        }

        return $node;
    }

    /** @return array<string, mixed> */
    private function parsePrimary(): array
    {
        $token = $this->consume();

        if ($token === null) {
            throw new InvalidArgumentException('Formula is incomplete.');
        }

        if (is_numeric($token)) {
            $value = (float) $token;
            if (! is_finite($value)) {
                throw new InvalidArgumentException('Formula contains a number outside the supported range.');
            }

            return ['type' => 'number', 'value' => $value];
        }

        if (preg_match('/^[A-Za-z_][A-Za-z0-9_]*$/', $token) === 1) {
            if (! isset($this->allowedVariables[$token])) {
                throw new InvalidArgumentException("Formula variable '{$token}' is not supported.");
            }

            return ['type' => 'variable', 'name' => $token];
        }

        if ($token === '(') {
            $node = $this->parseExpression();
            if (! $this->matches(')')) {
                throw new InvalidArgumentException('Formula has an unclosed parenthesis.');
            }
            $this->consume();

            return $node;
        }

        throw new InvalidArgumentException('Formula has an unexpected value or operator.');
    }

    /** @param array<string, mixed> $node
     * @param  array<string, mixed>  $variables
     */
    private function evaluateNode(array $node, array $variables): float
    {
        $result = match ($node['type']) {
            'number' => (float) $node['value'],
            'variable' => $this->resolveVariable((string) $node['name'], $variables),
            'unary' => $this->evaluateUnary((string) $node['operator'], $node['operand'], $variables),
            'binary' => $this->evaluateBinary(
                (string) $node['operator'],
                $node['left'],
                $node['right'],
                $variables,
            ),
            default => throw new InvalidArgumentException('Formula contains an invalid expression.'),
        };

        if (! is_finite($result)) {
            throw new InvalidArgumentException('Formula result is outside the supported numeric range.');
        }

        return $result;
    }

    /** @param array<string, mixed> $variables */
    private function resolveVariable(string $name, array $variables): float
    {
        $name = self::VARIABLE_ALIASES[$name] ?? $name;
        if (! array_key_exists($name, $variables) || ! is_numeric($variables[$name])) {
            throw new InvalidArgumentException("Formula variable '{$name}' is not available as a number.");
        }

        return (float) $variables[$name];
    }

    /** @param array<string, mixed> $node
     * @param  array<string, mixed>  $variables
     */
    private function evaluateUnary(string $operator, array $node, array $variables): float
    {
        $value = $this->evaluateNode($node, $variables);

        return $operator === '-' ? -$value : $value;
    }

    /** @param array<string, mixed> $left
     * @param  array<string, mixed>  $right
     * @param  array<string, mixed>  $variables
     */
    private function evaluateBinary(string $operator, array $left, array $right, array $variables): float
    {
        $leftValue = $this->evaluateNode($left, $variables);
        $rightValue = $this->evaluateNode($right, $variables);

        return match ($operator) {
            '+' => $leftValue + $rightValue,
            '-' => $leftValue - $rightValue,
            '*' => $leftValue * $rightValue,
            '/' => $rightValue === 0.0
                ? throw new InvalidArgumentException('Formula cannot divide by zero.')
                : $leftValue / $rightValue,
            '^' => $leftValue ** $rightValue,
            default => throw new InvalidArgumentException('Formula contains an unsupported operator.'),
        };
    }

    private function matches(string $token): bool
    {
        return ($this->tokens[$this->position] ?? null) === $token;
    }

    private function consume(): ?string
    {
        return $this->tokens[$this->position++] ?? null;
    }
}
