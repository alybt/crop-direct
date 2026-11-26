<?php

namespace App\Support;

/** Shared vocabulary for the generic, harvestable crop catalogue. */
class CropCatalog
{
    public const HARVEST_PERIODIC = 'periodic_harvest';
    public const HARVEST_CONTINUOUS = 'continuous_harvest';
    public const HARVEST_ONE_TIME = 'one_time';

    public const HARVEST_MODELS = [
        self::HARVEST_PERIODIC,
        self::HARVEST_CONTINUOUS,
        self::HARVEST_ONE_TIME,
    ];

    public const HARVEST_MODEL_LABELS = [
        self::HARVEST_PERIODIC => 'Periodic harvest',
        self::HARVEST_CONTINUOUS => 'Continuous harvest',
        self::HARVEST_ONE_TIME => 'One-time harvest',
    ];

    public const TYPE_FRUIT = 'fruit';
    public const TYPE_VEGETABLE = 'vegetable';
    public const TYPE_ROOT = 'root_crop';
    public const TYPE_GRAIN = 'grain';
    public const TYPE_LEGUME = 'legume';
    public const TYPE_HERB = 'herb_spice';
    public const TYPE_PLANTATION = 'plantation';
    public const TYPE_OTHER = 'other';

    /** Broad produce types; `other` keeps the catalogue open to new crops. */
    public const CROP_TYPES = [
        self::TYPE_FRUIT,
        self::TYPE_VEGETABLE,
        self::TYPE_ROOT,
        self::TYPE_GRAIN,
        self::TYPE_LEGUME,
        self::TYPE_HERB,
        self::TYPE_PLANTATION,
        self::TYPE_OTHER,
    ];

    public const CROP_TYPE_LABELS = [
        self::TYPE_FRUIT => 'Fruit',
        self::TYPE_VEGETABLE => 'Vegetable',
        self::TYPE_ROOT => 'Root crop',
        self::TYPE_GRAIN => 'Grain & cereal',
        self::TYPE_LEGUME => 'Legume',
        self::TYPE_HERB => 'Herb & spice',
        self::TYPE_PLANTATION => 'Plantation crop',
        self::TYPE_OTHER => 'Other produce',
    ];
}
