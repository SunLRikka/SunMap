// 由 tools/export-skill-catalog.js 导出。分类和条目索引来自 https://www.eftarkov.com/skill，说明和关联数据来自 SPT。
export const skillRecords = {
  "Metabolism": {
    "category": "physical",
    "wikiId": "68e27c5a9b104f3d76a8c251",
    "keywords": "metabolism",
    "description": "健康的新陈代谢会改善和增强饮食的效果，并使生理类技能维持得更久。",
    "rewards": [
      "67af4c17f4f1fb58a907f8f6",
      "67af4c1cc0e59d55e2010b97"
    ],
    "facilities": [
      {
        "module": "nutrition-unit",
        "stage": 3,
        "level": 3
      }
    ]
  },
  "Vitality": {
    "category": "physical",
    "wikiId": "6904a2c7e58d1f3b96a07425",
    "keywords": "vitality",
    "description": "活力可以减少身体某一部位受到致命伤害后，出血和立即死亡的概率，来提高你在受伤后存活的机会。",
    "requirements": [
      {
        "taskId": "5d25e2a986f77409dd5cdf2a",
        "level": 5
      }
    ],
    "rewards": [
      "5c0d1c4cd0928202a02a6f5c",
      "67af4c1991ee75c6d7060a16",
      "67af4c1a6c3ebfd8e6034916"
    ],
    "facilities": [
      {
        "module": "medstation",
        "stage": 3,
        "level": 3
      }
    ]
  },
  "Health": {
    "category": "physical",
    "wikiId": "68c1a7d25e9f403b7a6d118c",
    "keywords": "health",
    "description": "良好的健康可以加快被击中后伤口的回复速度，并降低骨折发生的几率，同时减少能量和水分的消耗。",
    "rewards": [
      "5d6fb2c086f77449da599c24",
      "66aba85403e0ee3101042877",
      "67af4c1991ee75c6d7060a16",
      "67af4c1a6c3ebfd8e6034916"
    ],
    "requirements": [
      {
        "taskId": "5c0d0d5086f774363760aef2",
        "level": 10
      }
    ],
    "facilities": [
      {
        "module": "medstation",
        "stage": 2,
        "level": 2
      }
    ]
  },
  "StressResistance": {
    "category": "physical",
    "wikiId": "6915f83b2c704ea19d6a3528",
    "keywords": "stress resistance",
    "description": "抗压可以提高抵抗受伤害性休克的几率，并减少因疼痛造成的手抖与颤栗。",
    "rewards": [
      "5c0d4e61d09282029f53920e",
      "5c0bbaa886f7746941031d82",
      "67af4c1405c58dc6f7056667",
      "67af4c169d95ad16e004fd86",
      "67af4c1991ee75c6d7060a16",
      "67af4c1a6c3ebfd8e6034916",
      "5edac63b930f5454f51e128b",
      "60e71c11d54b755a3b53eb65"
    ],
    "requirements": [
      {
        "taskId": "5c0bdb5286f774166e38eed4",
        "level": 5
      }
    ]
  },
  "Strength": {
    "category": "physical",
    "wikiId": "68f3d9182a6c4e75b019fa63",
    "keywords": "strength",
    "description": "增加力量可以让你跳得更高，冲刺更快，击打更用力，投掷更远，并承载更多的重量。",
    "rewards": [
      "67af4c17f4f1fb58a907f8f6",
      "67af4c1cc0e59d55e2010b97"
    ],
    "facilities": [
      {
        "module": "vents",
        "stage": 3,
        "level": 2
      }
    ]
  },
  "Immunity": {
    "category": "physical",
    "wikiId": "68d49b7f1c3a825e60f94d21",
    "keywords": "immunity",
    "description": "免疫会影响染病几率以及治愈的速度。",
    "rewards": [
      "5c0d1c4cd0928202a02a6f5c",
      "60e71c48c1bfa3050473b8e5",
      "67af4c1991ee75c6d7060a16",
      "67af4c1a6c3ebfd8e6034916"
    ]
  },
  "Endurance": {
    "category": "physical",
    "wikiId": "68b6f3a94d2c7e1a9f05b381",
    "keywords": "endurance",
    "description": "耐力影响跑步或跳跃时的耐力量和耐力消耗率，以及屏息时间和恢复呼吸速度。",
    "rewards": [
      "67af4c17f4f1fb58a907f8f6",
      "67af4c1cc0e59d55e2010b97"
    ],
    "facilities": [
      {
        "module": "heating",
        "stage": 2,
        "level": 1
      },
      {
        "module": "security",
        "stage": 2,
        "level": 2
      }
    ]
  },
  "SMG": {
    "category": "combat",
    "wikiId": "6aae279d6f4b158c3a97e042",
    "keywords": "submachine guns",
    "description": "冲锋枪使用技能可以提升对冲锋枪的后坐力控制及总体掌握。",
    "rewards": [
      "67af4c1d8c9482eca103e477",
      "5c0bd01e86f7747cdd799e56",
      "5edac63b930f5454f51e128b",
      "60e71bb4e456d449cd47ca75",
      "6179b5eabca27a099552e052"
    ]
  },
  "Melee": {
    "category": "combat",
    "wikiId": "6a59d2481e7c635f90b4a321",
    "keywords": "melee",
    "description": "近战武器使用技能",
    "rewards": [
      "63a9b36cc31b00242d28a99f",
      "67af4c1d8c9482eca103e477"
    ]
  },
  "DMR": {
    "category": "combat",
    "wikiId": "6a048bc31d7e529f406a8312",
    "keywords": "dmrs",
    "description": "精确射手步枪使用技能可以提升对精确射手步枪的后坐力控制及总体掌握。",
    "rewards": [
      "5c0d4e61d09282029f53920e",
      "63a9b229813bba58a50c9ee5",
      "67af4c1d8c9482eca103e477"
    ]
  },
  "Launcher": {
    "category": "combat",
    "wikiId": "6a37bf826c1e509d4a83f271",
    "keywords": "grenade launchers",
    "description": "火箭发射器技能可提升对火箭筒类武器的整体控制能力，减少后坐力与装填时间。",
    "rewards": [
      "67b45467814ab0ffa000c7e7",
      "60e71b62a0beca400d69efc4",
      "67af4c1d8c9482eca103e477"
    ]
  },
  "LMG": {
    "category": "combat",
    "wikiId": "6a48c1375d9f204e8b61a732",
    "keywords": "light machine guns",
    "description": "轻机枪使用技能可以提升对轻机枪的后坐力控制及总体掌握。",
    "rewards": [
      "675c1ff1a757ddd00404f0aa",
      "6574e0dedc0d635f633a5805",
      "67af4c1d8c9482eca103e477"
    ]
  },
  "Pistol": {
    "category": "combat",
    "wikiId": "6a6ae3592f8d741c5b03e612",
    "keywords": "pistols",
    "description": "手枪使用技能可以提升对手枪的后坐力控制及总体掌握。",
    "rewards": [
      "67af4c1d8c9482eca103e477",
      "60e71ccb5688f6424c7bfec4",
      "60e71ce009d7c801eb0c0ec6"
    ]
  },
  "Sniper": {
    "category": "combat",
    "wikiId": "6a7bf46a3c1e825d9074b613",
    "keywords": "bolt-action rifles",
    "description": "栓动式步枪操作技能可以提升使用栓动式步枪时的整体控枪能力、降低武器后座以及加快装填速度。",
    "rewards": [
      "5d6fbc2886f77449d825f9d3",
      "5c0be13186f7746f016734aa",
      "5c0bde0986f77479cf22c2f8",
      "5d25e4ca86f77409dd5cdf2c"
    ]
  },
  "Assault": {
    "category": "combat",
    "wikiId": "69f37a825e1c406d9b84f213",
    "keywords": "assault rifles",
    "description": "突击步枪使用技能可以提升对突击步枪的后坐力控制及总体掌握。",
    "rewards": [
      "67af4c1d8c9482eca103e477"
    ]
  },
  "AttachedLauncher": {
    "category": "combat",
    "wikiId": "6abf38ae7c5d269f4b08a153",
    "keywords": "underbarrel launchers",
    "description": "下挂式榴弹发射器技能可提升对下挂榴弹发射器的整体控制能力，减少后坐力与装填时间。",
    "rewards": [
      "67b45467814ab0ffa000c7e7",
      "60e71b62a0beca400d69efc4",
      "67af4c1d8c9482eca103e477"
    ]
  },
  "Shotgun": {
    "category": "combat",
    "wikiId": "6a9d168c5e3a047f2b86d931",
    "keywords": "shotguns",
    "description": "霰弹枪使用技能可以提升对霰弹枪的后坐力控制及总体掌握。",
    "rewards": [
      "63a9b36cc31b00242d28a99f",
      "5c0bc91486f7746ab41857a2",
      "67af4c1d8c9482eca103e477",
      "60e71e8ed54b755a3b53eb67"
    ]
  },
  "HMG": {
    "category": "combat",
    "wikiId": "6a26ae153f7d842c905b6318",
    "keywords": "heavy machine guns",
    "description": "重机枪使用技能可以提升对重机枪的后坐力控制及总体掌握。",
    "rewards": [
      "675c1ff1a757ddd00404f0aa",
      "6574e0dedc0d635f633a5805",
      "67af4c1d8c9482eca103e477"
    ]
  },
  "Revolver": {
    "category": "combat",
    "wikiId": "6a8c057b4d2f936e1a75c824",
    "keywords": "revolvers",
    "description": "左轮手枪使用技能",
    "rewards": [
      "67af4c1d8c9482eca103e477",
      "60e71ccb5688f6424c7bfec4",
      "60e71ce009d7c801eb0c0ec6"
    ]
  },
  "AimDrills": {
    "category": "combat",
    "wikiId": "6ac049bf8d6e371a5c19b264",
    "keywords": "aim drills",
    "description": "瞄准训练将提高你的瞄准速度，使你瞄准时更安静",
    "rewards": [
      "63a9b229813bba58a50c9ee5",
      "67af4c1d8c9482eca103e477",
      "67af4c1405c58dc6f7056667",
      "67af4c169d95ad16e004fd86",
      "5c0bd01e86f7747cdd799e56",
      "5c0d4c12d09282029f539173",
      "6179b5eabca27a099552e052"
    ]
  },
  "TroubleShooting": {
    "category": "combat",
    "wikiId": "6ad15ac09e7f482b6d20c375",
    "keywords": "troubleshooting",
    "description": "排除故障技能有助于排除武器故障。",
    "rewards": [
      "5c0be13186f7746f016734aa",
      "67af4c1d8c9482eca103e477",
      "67af4c1405c58dc6f7056667",
      "67af4c169d95ad16e004fd86",
      "67af4c17f4f1fb58a907f8f6",
      "67af4c1cc0e59d55e2010b97",
      "68db9c7557bc51a8c804c14b"
    ]
  },
  "Throwing": {
    "category": "combat",
    "wikiId": "6a159d742e8c301f6b47a925",
    "keywords": "throwables",
    "description": "投掷武器使用技能可以让你将手榴弹扔的更远，并且消耗更少的能量。",
    "rewards": [
      "6a4532e48e82d8ffea0c3eae",
      "67af4c1d8c9482eca103e477",
      "60e71e8ed54b755a3b53eb67"
    ]
  },
  "HideoutManagement": {
    "category": "practical",
    "wikiId": "69bf13d82a5e704c916b4372",
    "keywords": "hideout management",
    "description": "高效的管理藏身处，允许您在生产中使用更少的燃料和过滤器，并增加区域奖励。",
    "rewards": [
      "60effd818b669d08a35bfad5",
      "67af4c17f4f1fb58a907f8f6",
      "67af4c1991ee75c6d7060a16",
      "67af4c1a6c3ebfd8e6034916",
      "67af4c1cc0e59d55e2010b97"
    ],
    "facilities": [
      {
        "module": "library",
        "stage": 1,
        "level": 5
      }
    ]
  },
  "MagDrills": {
    "category": "practical",
    "wikiId": "699d284f7c1a635e0b94d821",
    "keywords": "mag drills",
    "description": "针对弹匣掌握的技能——装填和卸载弹药以及检查弹匣中的剩余子弹数。",
    "rewards": [
      "60e71b62a0beca400d69efc4",
      "67af4c17f4f1fb58a907f8f6",
      "67af4c1cc0e59d55e2010b97",
      "60e71bb4e456d449cd47ca75",
      "63a9ae24009ffc6a551631a5"
    ]
  },
  "Crafting": {
    "category": "practical",
    "wikiId": "69ae5c137d824f609b31a472",
    "keywords": "crafting",
    "description": "提高工艺技能可以减少物品的生产时间，包括那些循环生产的物品。",
    "rewards": [
      "67af4c17f4f1fb58a907f8f6",
      "67af4c1991ee75c6d7060a16",
      "67af4c1a6c3ebfd8e6034916",
      "67af4c1cc0e59d55e2010b97"
    ]
  },
  "Surgery": {
    "category": "practical",
    "wikiId": "698c71a35e2b904f6d18c247",
    "keywords": "surgery",
    "description": "在紧急情况下，进行野战手术的能力可以挽救你的生命。你这个技能学得越好，你的操作就越快越好。",
    "rewards": [
      "5d25e2a986f77409dd5cdf2a",
      "66aba85403e0ee3101042877",
      "60e71c48c1bfa3050473b8e5",
      "67af4c1991ee75c6d7060a16",
      "67af4c1a6c3ebfd8e6034916"
    ]
  },
  "Search": {
    "category": "practical",
    "wikiId": "697bd42e1a8f653c9072b514",
    "keywords": "search",
    "description": "搜索技能可以让你更加快速高效地搜索尸体及容器。",
    "rewards": [
      "5c0bbaa886f7746941031d82",
      "67af4c1991ee75c6d7060a16",
      "67af4c1a6c3ebfd8e6034916",
      "60e71c11d54b755a3b53eb65"
    ]
  },
  "CovertMovement": {
    "category": "practical",
    "wikiId": "696af3185d7c204e9b61a473",
    "keywords": "covert movement",
    "description": "隐蔽行动可以让你缓慢移动时的脚步声更轻，并缩小声音传播的范围。",
    "rewards": [
      "626bdcc3a371ee3a7a3514c5",
      "67af4c1405c58dc6f7056667",
      "67af4c169d95ad16e004fd86",
      "5edab4b1218d181e29451435",
      "6764174c86addd02bc033d68"
    ]
  },
  "WeaponTreatment": {
    "category": "practical",
    "wikiId": "69e269f14c7d835a0b92e613",
    "keywords": "weapon maintenance",
    "description": "武器维护和保养技能。",
    "rewards": [
      "60e71d23c1bfa3050473b8e6",
      "67af4c1d8c9482eca103e477",
      "67af4c1405c58dc6f7056667",
      "67af4c169d95ad16e004fd86",
      "68db9c7557bc51a8c804c14b"
    ]
  },
  "LightVests": {
    "category": "practical",
    "wikiId": "69c047a51e8d236b7f94c321",
    "keywords": "light vests",
    "description": "轻型防弹衣穿着技能可以增加机动力，降低被击穿和受近战攻击时健康的损害。",
    "rewards": [
      "67af4c1405c58dc6f7056667",
      "67af4c169d95ad16e004fd86"
    ]
  },
  "HeavyVests": {
    "category": "practical",
    "wikiId": "69d158c37b2a904e6f81d425",
    "keywords": "heavy vests",
    "description": "重型护甲穿着技能可以降低被击穿后对健康的损害，降低爆炸伤害对护甲自身和健康的影响，并且增强机动力。",
    "rewards": [
      "67af4c1405c58dc6f7056667",
      "67af4c169d95ad16e004fd86"
    ]
  },
  "Perception": {
    "category": "mental",
    "wikiId": "6959b7c14e2d836a0f5c9273",
    "keywords": "perception",
    "description": "提高瞄准专注力，并使周围战利品的发现更加容易。",
    "rewards": [
      "67af4c1405c58dc6f7056667",
      "67af4c169d95ad16e004fd86",
      "67af4c1991ee75c6d7060a16",
      "67af4c1a6c3ebfd8e6034916"
    ]
  },
  "Charisma": {
    "category": "mental",
    "wikiId": "6937a4d25f816c0e9b3a5721",
    "keywords": "charisma",
    "description": "魅力会影响商人各项服务的折扣力度。",
    "rewards": [
      "5d4bec3486f7743cac246665",
      "5c1141f386f77430ff393792",
      "67af4c17f4f1fb58a907f8f6",
      "67af4c1cc0e59d55e2010b97",
      "68ee1c18b4e5bc9a68018cd7"
    ],
    "requirements": [
      {
        "taskId": "5ae4499a86f77449783815db",
        "level": 10
      }
    ]
  },
  "Intellect": {
    "category": "mental",
    "wikiId": "6948e2b73c5a910f6d147a82",
    "keywords": "intellect",
    "description": "高智力会提高检视物品和撬锁的速度，并且会提高武器维修的质量。",
    "rewards": [
      "60e71d23c1bfa3050473b8e6",
      "6942b44f891369fc790e385a",
      "67af4c17f4f1fb58a907f8f6",
      "67af4c1cc0e59d55e2010b97",
      "5c0bde0986f77479cf22c2f8"
    ]
  },
  "Attention": {
    "category": "mental",
    "wikiId": "6926c1e94b3f705a8d217c63",
    "keywords": "attention",
    "description": "专注可以提升搜刮各种容器的速度。",
    "requirements": [
      {
        "taskId": "5ac346e886f7741d6118b99b",
        "level": 8
      }
    ],
    "rewards": [
      "5c0bc91486f7746ab41857a2",
      "67af4c1405c58dc6f7056667",
      "67af4c169d95ad16e004fd86",
      "67af4c1991ee75c6d7060a16",
      "67af4c1a6c3ebfd8e6034916",
      "6764174c86addd02bc033d68"
    ],
    "facilities": [
      {
        "module": "intelligence-center",
        "stage": 2,
        "level": 3
      },
      {
        "module": "water-collector",
        "stage": 2,
        "level": 3
      }
    ]
  }
};
export const skillBoosts = {
  "practical": [
    {
      "module": "library",
      "stage": 1,
      "percent": 30
    }
  ],
  "combat": [
    {
      "module": "shooting-range",
      "stage": 3,
      "percent": 10
    },
    {
      "module": "hall-of-fame",
      "stage": 1,
      "percent": 0
    }
  ],
  "physical": [
    {
      "module": "air-filtering-unit",
      "stage": 1,
      "percent": 40
    },
    {
      "module": "defective-wall",
      "stage": 2,
      "percent": -3
    }
  ]
};
