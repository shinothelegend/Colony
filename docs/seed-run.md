# Seeding run, 2026-12-17 (testnet)

Command: node --env-file=.env apps/server/src/seed.ts --members 5000 (first 60 in a trial run, then resumed)
Seeder (sponsor of every seeded member): GBKVCMECQ43M5ETJ3I56ITLAWXKJCORLEQANFY2RBNUNQXOJN2OMIF3F

Result after the run (from /api/stats and the XLM asset contract):
- members on-chain: 5,016 (5,000 seeded, 16 organic from tests and the web app)
- held for members: 46,197,089,709 stroops XLM; colony's XLM balance in the SAC: 46,197,089,709 (equal)
- salary streams running: 37; transactions indexed: 456
- seeder spent 4,502.28 XLM in 394 transactions (deposits are most of it; fees ~0.16 XLM per member)

Batches that the contract rejected (execute_batch is all-or-nothing, so the whole chunk of 20 was skipped):
- 14:27:37 seed transfers chunk at 60 failed: InsufficientBalance
- 14:28:07 seed transfers chunk at 120 failed: InsufficientBalance
- 14:30:27 payroll chunk at 0 failed: InsufficientBalance

Full log:

    13:55:24 seeder GBKVCMECQ43M5ETJ3I56ITLAWXKJCORLEQANFY2RBNUNQXOJN2OMIF3F  balance 9168.7585641 XLM; target 5000 members; have 60
    13:55:30 joined 61..110 -> #73..#122  f0262eab44
    13:55:35 joined 111..160 -> #123..#172  27ce9d28a0
    13:55:40 joined 161..210 -> #173..#222  3271d0d5bf
    13:55:45 joined 211..260 -> #223..#272  098e79461f
    13:55:50 joined 261..310 -> #273..#322  3607069d70
    13:55:56 joined 311..360 -> #323..#372  937dc820b9
    13:56:01 joined 361..410 -> #373..#422  b078ac1b12
    13:56:05 joined 411..460 -> #423..#472  0cb75b974c
    13:56:10 joined 461..510 -> #473..#522  e7cb880638
    13:56:15 joined 511..560 -> #523..#572  478c127741
    13:56:20 deposited 61..80  cdec470571
    13:56:25 deposited 81..100  38db6cd7f1
    13:56:30 deposited 101..120  79dee2ab63
    13:56:36 deposited 121..140  46734fbf7d
    13:56:41 deposited 141..160  1c6e25fd66
    13:56:45 deposited 161..180  d4437175fe
    13:56:50 deposited 181..200  4eb88a95ad
    13:56:56 deposited 201..220  413ee4d07b
    13:57:00 deposited 221..240  fe21d65830
    13:57:05 deposited 241..260  caa3f079af
    13:57:10 deposited 261..280  dc775eab7a
    13:57:15 deposited 281..300  c7a4d007df
    13:57:20 deposited 301..320  5ed32c3d30
    13:57:25 deposited 321..340  f33e08994d
    13:57:31 deposited 341..360  a5c6ccdd72
    13:57:35 deposited 361..380  e10dbd4ad5
    13:57:40 deposited 381..400  3a5186d4f6
    13:57:46 deposited 401..420  c3537a521b
    13:57:50 deposited 421..440  07bd96b4ce
    13:57:55 deposited 441..460  cf79d9a724
    13:58:00 deposited 461..480  18321937b6
    13:58:06 deposited 481..500  4479474a0c
    13:58:10 deposited 501..520  117d7c7a61
    13:58:15 deposited 521..540  3c15af5b7f
    13:58:21 deposited 541..560  7f2f6deecf
    13:58:25 joined 561..610 -> #573..#622  e3714770cc
    13:58:30 joined 611..660 -> #623..#672  7a7edc3842
    13:58:35 joined 661..710 -> #673..#722  9977079bca
    13:58:40 joined 711..760 -> #723..#772  e585a2355e
    13:58:46 joined 761..810 -> #773..#822  a52e437a9d
    13:58:51 joined 811..860 -> #823..#872  64c8ed6ef4
    13:58:55 joined 861..910 -> #873..#922  ed9566da63
    13:59:00 joined 911..960 -> #923..#972  d609a9979f
    13:59:05 joined 961..1010 -> #973..#1022  e3b83ca920
    13:59:10 joined 1011..1060 -> #1023..#1072  4de8f033db
    13:59:16 deposited 561..580  407fc169da
    13:59:20 deposited 581..600  7c5b8a94e8
    13:59:25 deposited 601..620  f17f78111b
    13:59:30 deposited 621..640  637988c773
    13:59:35 deposited 641..660  99ffdb9a06
    13:59:40 deposited 661..680  b52daf3d38
    13:59:45 deposited 681..700  6584e63bd9
    13:59:51 deposited 701..720  3fa6dbef5d
    13:59:55 deposited 721..740  382845d428
    14:00:00 deposited 741..760  34d0f23d4d
    14:00:06 deposited 761..780  ad38c1554a
    14:00:10 deposited 781..800  c33b2623e6
    14:00:15 deposited 801..820  951a81b8cc
    14:00:20 deposited 821..840  528c363d78
    14:00:25 deposited 841..860  e46526e169
    14:00:30 deposited 861..880  3d58a2b047
    14:00:35 deposited 881..900  fa4e01171e
    14:00:41 deposited 901..920  fc97d31641
    14:00:45 deposited 921..940  853ded44a7
    14:00:50 deposited 941..960  e52baeea7f
    14:00:56 deposited 961..980  aaffa29f67
    14:01:00 deposited 981..1000  78051246b0
    14:01:05 deposited 1001..1020  fb9bd2af90
    14:01:10 deposited 1021..1040  b3e8f46e51
    14:01:16 deposited 1041..1060  3ff951e817
    14:01:20 joined 1061..1110 -> #1073..#1122  37209cf85d
    14:01:25 joined 1111..1160 -> #1123..#1172  1dfe99614d
    14:01:30 joined 1161..1210 -> #1173..#1222  a0ea925cf2
    14:01:36 joined 1211..1260 -> #1223..#1272  3f518b30ce
    14:01:41 joined 1261..1310 -> #1273..#1322  22f412e45a
    14:01:46 joined 1311..1360 -> #1323..#1372  d5ce66ed93
    14:01:51 joined 1361..1410 -> #1373..#1422  f95cdefdfe
    14:01:55 joined 1411..1460 -> #1423..#1472  8a4e6debe3
    14:02:00 joined 1461..1510 -> #1473..#1522  c747579c17
    14:02:05 joined 1511..1560 -> #1523..#1572  3afa27e4be
    14:02:11 deposited 1061..1080  dac13b6c37
    14:02:15 deposited 1081..1100  a2a3a62743
    14:02:20 deposited 1101..1120  d2429fc660
    14:02:25 deposited 1121..1140  868997bfc9
    14:02:31 deposited 1141..1160  bab2abaa26
    14:02:35 deposited 1161..1180  0edf08157a
    14:02:40 deposited 1181..1200  82ec894292
    14:02:45 deposited 1201..1220  8121552b11
    14:02:51 deposited 1221..1240  d58e842646
    14:02:55 deposited 1241..1260  0be77f5ff9
    14:03:00 deposited 1261..1280  dd46ae2df1
    14:03:06 deposited 1281..1300  cd1844eea5
    14:03:10 deposited 1301..1320  c06f64b0a8
    14:03:15 deposited 1321..1340  4a9c166fef
    14:03:21 deposited 1341..1360  08be1647f2
    14:03:25 deposited 1361..1380  261e25608f
    14:03:30 deposited 1381..1400  120acbd4b6
    14:03:36 deposited 1401..1420  3eab5fa6a9
    14:03:40 deposited 1421..1440  acd9da9d62
    14:03:45 deposited 1441..1460  17d68ebf9a
    14:03:50 deposited 1461..1480  cca778c2dc
    14:03:55 deposited 1481..1500  d2632ab886
    14:04:00 deposited 1501..1520  9143c78385
    14:04:05 deposited 1521..1540  ea5c57e063
    14:04:11 deposited 1541..1560  edf6268e61
    14:04:15 joined 1561..1610 -> #1573..#1622  540bc4ea60
    14:04:20 joined 1611..1660 -> #1623..#1672  400093beab
    14:04:25 joined 1661..1710 -> #1673..#1722  643e5debe6
    14:04:30 joined 1711..1760 -> #1723..#1772  9e869a15ee
    14:04:36 joined 1761..1810 -> #1773..#1822  9bda36126b
    14:04:40 joined 1811..1860 -> #1823..#1872  925c0e6a84
    14:04:45 joined 1861..1910 -> #1873..#1922  39f4e6d41c
    14:04:50 joined 1911..1960 -> #1923..#1972  4a65e670e3
    14:04:55 joined 1961..2010 -> #1973..#2022  c0762d7d00
    14:05:01 joined 2011..2060 -> #2023..#2072  e6891bc9d4
    14:05:05 deposited 1561..1580  a8de803237
    14:05:10 deposited 1581..1600  4f0ba06c91
    14:05:16 deposited 1601..1620  369bd7185b
    14:05:20 deposited 1621..1640  bebd92b82e
    14:05:25 deposited 1641..1660  f9467c0059
    14:05:30 deposited 1661..1680  7db2de2c9d
    14:05:35 deposited 1681..1700  c675d96ad9
    14:05:40 deposited 1701..1720  242328c260
    14:05:45 deposited 1721..1740  1cd7145fe2
    14:05:50 deposited 1741..1760  a53e0a84ce
    14:05:55 deposited 1761..1780  3ddf2a7e7c
    14:06:00 deposited 1781..1800  4f07a545cb
    14:06:06 deposited 1801..1820  89b1383910
    14:06:10 deposited 1821..1840  48131f2a55
    14:06:15 deposited 1841..1860  df727ad69d
    14:06:21 deposited 1861..1880  e6c42c51fb
    14:06:25 deposited 1881..1900  4f0bf87a0d
    14:06:30 deposited 1901..1920  deb04faa37
    14:06:36 deposited 1921..1940  a2ad2456ec
    14:06:40 deposited 1941..1960  df70169248
    14:06:45 deposited 1961..1980  36240d33fd
    14:06:51 deposited 1981..2000  db1441fff4
    14:06:56 deposited 2001..2020  8693b38993
    14:07:01 deposited 2021..2040  b9a75524c2
    14:07:06 deposited 2041..2060  d8901bf3d4
    14:07:11 joined 2061..2110 -> #2073..#2122  c5c88790ed
    14:07:15 joined 2111..2160 -> #2123..#2172  e9b07b5c88
    14:07:21 joined 2161..2210 -> #2173..#2222  7c41e10ffe
    14:07:25 joined 2211..2260 -> #2223..#2272  2e133de613
    14:07:30 joined 2261..2310 -> #2273..#2322  c21145fa9c
    14:07:36 joined 2311..2360 -> #2323..#2372  14a08c2444
    14:07:40 joined 2361..2410 -> #2373..#2422  7177020b25
    14:07:45 joined 2411..2460 -> #2423..#2472  156c477231
    14:07:51 joined 2461..2510 -> #2473..#2522  a2dd6584c5
    14:07:55 joined 2511..2560 -> #2523..#2572  ec76be8603
    14:08:00 deposited 2061..2080  fb1d4a0c45
    14:08:05 deposited 2081..2100  fd576df8db
    14:08:10 deposited 2101..2120  cc447897b1
    14:08:15 deposited 2121..2140  43e8ff8d66
    14:08:20 deposited 2141..2160  19b43e6121
    14:08:25 deposited 2161..2180  8633e677a9
    14:08:30 deposited 2181..2200  0ebc775262
    14:08:35 deposited 2201..2220  02327a330a
    14:08:40 deposited 2221..2240  a92010fdbc
    14:08:45 deposited 2241..2260  1ebdb894ec
    14:08:50 deposited 2261..2280  68de963151
    14:08:55 deposited 2281..2300  156054fc83
    14:09:00 deposited 2301..2320  538bbdce58
    14:09:05 deposited 2321..2340  0b289a0cd5
    14:09:10 deposited 2341..2360  82b3d61f9b
    14:09:15 deposited 2361..2380  bfcb54347f
    14:09:20 deposited 2381..2400  f6eb427bc9
    14:09:26 deposited 2401..2420  22dee8d340
    14:09:31 deposited 2421..2440  8721a7a4fe
    14:09:36 deposited 2441..2460  5deecd36e7
    14:09:41 deposited 2461..2480  44e570e4e6
    14:09:46 deposited 2481..2500  3e11594044
    14:09:51 deposited 2501..2520  4c57802d2c
    14:09:56 deposited 2521..2540  e3d5a6d8d3
    14:10:01 deposited 2541..2560  354a6f8ee9
    14:10:06 joined 2561..2610 -> #2573..#2622  8b92f05d81
    14:10:10 joined 2611..2660 -> #2623..#2672  7e7ecc5d05
    14:10:16 joined 2661..2710 -> #2673..#2722  c3841f4b69
    14:10:20 joined 2711..2760 -> #2723..#2772  0dee9a2ab2
    14:10:25 joined 2761..2810 -> #2773..#2822  33689c79e9
    14:10:36 joined 2811..2860 -> #2823..#2872  7ee9426d7a
    14:10:40 joined 2861..2910 -> #2873..#2922  d563095982
    14:10:46 joined 2911..2960 -> #2923..#2972  85ca9ef387
    14:10:51 joined 2961..3010 -> #2973..#3022  12004cbd8a
    14:10:55 joined 3011..3060 -> #3023..#3072  2e9fe083ea
    14:11:00 deposited 2561..2580  4ca5bee226
    14:11:05 deposited 2581..2600  fd15492186
    14:11:10 deposited 2601..2620  a4abb78e5b
    14:11:15 deposited 2621..2640  680de823e3
    14:11:20 deposited 2641..2660  7070da4733
    14:11:25 deposited 2661..2680  4aa0bf4b5d
    14:11:31 deposited 2681..2700  e6146e6046
    14:11:36 deposited 2701..2720  da3f0f5db1
    14:11:41 deposited 2721..2740  4c36205595
    14:11:46 deposited 2741..2760  ceade3e054
    14:11:51 deposited 2761..2780  b8d1d2a324
    14:11:56 deposited 2781..2800  94e0b4c28c
    14:12:01 deposited 2801..2820  def7ecf6fd
    14:12:06 deposited 2821..2840  c49fa2e573
    14:12:11 deposited 2841..2860  ccb5472783
    14:12:15 deposited 2861..2880  ed60d83c69
    14:12:20 deposited 2881..2900  175dcb4807
    14:12:25 deposited 2901..2920  e6984ef1e5
    14:12:30 deposited 2921..2940  d098f5caab
    14:12:35 deposited 2941..2960  18dc3bb667
    14:12:40 deposited 2961..2980  25d56fcb5c
    14:12:46 deposited 2981..3000  ac9e40df5c
    14:12:50 deposited 3001..3020  726ff24ece
    14:12:56 deposited 3021..3040  18c7b639fb
    14:13:00 deposited 3041..3060  5b2b566b3b
    14:13:05 joined 3061..3110 -> #3073..#3122  16f3b40faf
    14:13:11 joined 3111..3160 -> #3123..#3172  05ee05f9fa
    14:13:15 joined 3161..3210 -> #3173..#3222  870530e9aa
    14:13:20 joined 3211..3260 -> #3223..#3272  82683f9d6c
    14:13:26 joined 3261..3310 -> #3273..#3322  853002c0f4
    14:13:31 joined 3311..3360 -> #3323..#3372  5ffd348011
    14:13:36 joined 3361..3410 -> #3373..#3422  6bbdaf7b92
    14:13:41 joined 3411..3460 -> #3423..#3472  ca65c1f098
    14:13:45 joined 3461..3510 -> #3473..#3522  7e3955a92b
    14:13:51 joined 3511..3560 -> #3523..#3572  7bab53f683
    14:13:56 deposited 3061..3080  732e031abc
    14:14:01 deposited 3081..3100  15fbe831eb
    14:14:06 deposited 3101..3120  08e159ba16
    14:14:11 deposited 3121..3140  3775d6e7cc
    14:14:16 deposited 3141..3160  975ec0935b
    14:14:21 deposited 3161..3180  354def34ae
    14:14:26 deposited 3181..3200  81a9dee8fd
    14:14:31 deposited 3201..3220  75cec4b88b
    14:14:36 deposited 3221..3240  5f66e66a17
    14:14:40 deposited 3241..3260  da2e141436
    14:14:45 deposited 3261..3280  102c2bce0d
    14:14:50 deposited 3281..3300  5e027d78d5
    14:14:55 deposited 3301..3320  3b13f82170
    14:15:00 deposited 3321..3340  d01f1911fd
    14:15:05 deposited 3341..3360  b5e80fb88d
    14:15:10 deposited 3361..3380  583176a592
    14:15:15 deposited 3381..3400  c01e06fabb
    14:15:20 deposited 3401..3420  af1f82d8f1
    14:15:25 deposited 3421..3440  ebfbbcb4aa
    14:15:30 deposited 3441..3460  8c5b0a3d27
    14:15:35 deposited 3461..3480  d8295d6077
    14:15:40 deposited 3481..3500  d3e7d4460a
    14:15:45 deposited 3501..3520  7cdbd96fda
    14:15:50 deposited 3521..3540  d96a0394c7
    14:15:55 deposited 3541..3560  27027fa43c
    14:16:01 joined 3561..3610 -> #3573..#3622  269729f8de
    14:16:06 joined 3611..3660 -> #3623..#3672  c77c2d1b5c
    14:16:10 joined 3661..3710 -> #3673..#3722  0a7ea0af46
    14:16:16 joined 3711..3760 -> #3723..#3772  972d53443f
    14:16:21 joined 3761..3810 -> #3773..#3822  0bf5868f74
    14:16:25 joined 3811..3860 -> #3823..#3872  d03b14109a
    14:16:31 joined 3861..3910 -> #3873..#3922  4e8a02fb21
    14:16:36 joined 3911..3960 -> #3923..#3972  97734ae7ec
    14:16:40 joined 3961..4010 -> #3973..#4022  1103117de1
    14:16:46 joined 4011..4060 -> #4023..#4072  cdb16f3304
    14:16:51 deposited 3561..3580  ebc025668c
    14:16:56 deposited 3581..3600  c48cb25a70
    14:17:01 deposited 3601..3620  d24fe55d3f
    14:17:06 deposited 3621..3640  1d105a881e
    14:17:10 deposited 3641..3660  7ac652aa8a
    14:17:16 deposited 3661..3680  1d54af5114
    14:17:21 deposited 3681..3700  46af76817f
    14:17:26 deposited 3701..3720  e6b1b7b743
    14:17:30 deposited 3721..3740  635300bb27
    14:17:35 deposited 3741..3760  bdb44770fa
    14:17:41 deposited 3761..3780  8642aa62d8
    14:17:45 deposited 3781..3800  efd76835d9
    14:17:50 deposited 3801..3820  127ff57232
    14:17:55 deposited 3821..3840  85e4ae2d83
    14:18:00 deposited 3841..3860  eda1107e7f
    14:18:05 deposited 3861..3880  b89ba39392
    14:18:10 deposited 3881..3900  8d94b72352
    14:18:15 deposited 3901..3920  f9ee53e45a
    14:18:20 deposited 3921..3940  4045797142
    14:18:25 deposited 3941..3960  04093cfc89
    14:18:30 deposited 3961..3980  8e2a279ab7
    14:18:35 deposited 3981..4000  ce8b74d6e2
    14:18:40 deposited 4001..4020  09f80232e0
    14:18:45 deposited 4021..4040  5badab40fc
    14:18:50 deposited 4041..4060  76ab2f1834
    14:18:56 joined 4061..4110 -> #4073..#4122  116d5076cb
    14:19:01 joined 4111..4160 -> #4123..#4172  c88e419ade
    14:19:05 joined 4161..4210 -> #4173..#4222  714b671bcf
    14:19:11 joined 4211..4260 -> #4223..#4272  acb2bb7119
    14:19:16 joined 4261..4310 -> #4273..#4322  fd30def2af
    14:19:20 joined 4311..4360 -> #4323..#4372  7b05a2406e
    14:19:26 joined 4361..4410 -> #4373..#4422  95d531436f
    14:19:30 joined 4411..4460 -> #4423..#4472  feec077a3a
    14:19:35 joined 4461..4510 -> #4473..#4522  cad72c2865
    14:19:41 joined 4511..4560 -> #4523..#4572  64e4ff2164
    14:19:46 deposited 4061..4080  0485d089ec
    14:19:50 deposited 4081..4100  777d4dd68a
    14:19:55 deposited 4101..4120  2314438172
    14:20:00 deposited 4121..4140  7f2d41f4ec
    14:20:05 deposited 4141..4160  eac1c5a589
    14:20:10 deposited 4161..4180  44c24e331f
    14:20:15 deposited 4181..4200  aa9e741698
    14:20:20 deposited 4201..4220  53dab0471a
    14:20:25 deposited 4221..4240  6bc0d5f4d8
    14:20:30 deposited 4241..4260  b7659116e6
    14:20:35 deposited 4261..4280  7d77a36ff8
    14:20:40 deposited 4281..4300  7428defdcb
    14:20:45 deposited 4301..4320  b9eec4c2b9
    14:20:50 deposited 4321..4340  2128297fa1
    14:20:55 deposited 4341..4360  7c999fe53a
    14:21:00 deposited 4361..4380  c6f117bda3
    14:21:05 deposited 4381..4400  8dd25312bd
    14:21:11 deposited 4401..4420  6af24961eb
    14:21:16 deposited 4421..4440  7cc24853e9
    14:21:21 deposited 4441..4460  b386f787e9
    14:21:26 deposited 4461..4480  b15b0750b9
    14:21:31 deposited 4481..4500  57858e454b
    14:21:36 deposited 4501..4520  1f0d37a319
    14:21:41 deposited 4521..4540  40aead287c
    14:21:46 deposited 4541..4560  e0bfedc37e
    14:21:51 joined 4561..4610 -> #4574..#4623  4d438302be
    14:21:55 joined 4611..4660 -> #4624..#4673  433e1a7aa6
    14:22:01 joined 4661..4710 -> #4674..#4723  bca931c2d6
    14:22:05 joined 4711..4760 -> #4724..#4773  df4bb0f1d6
    14:22:11 joined 4761..4810 -> #4774..#4823  3a38f92546
    14:22:16 joined 4811..4860 -> #4824..#4873  e06d259ea8
    14:22:20 joined 4861..4910 -> #4874..#4923  02d390b1ba
    14:22:26 joined 4911..4960 -> #4924..#4973  0150efd653
    14:22:31 joined 4961..5000 -> #4974..#5013  3e636c4e05
    14:22:35 deposited 4561..4580  08998fd02f
    14:22:40 deposited 4581..4600  639937a081
    14:22:45 deposited 4601..4620  70c3afeda3
    14:22:50 deposited 4621..4640  2d93027266
    14:22:55 deposited 4641..4660  b08e2bf85e
    14:23:00 deposited 4661..4680  65aa842cb1
    14:23:05 deposited 4681..4700  eefc309039
    14:23:10 deposited 4701..4720  b76ef35601
    14:23:15 deposited 4721..4740  af9fb83224
    14:23:20 deposited 4741..4760  14bc9ba5ca
    14:23:25 deposited 4761..4780  5c84f88301
    14:23:30 deposited 4781..4800  45ee9cfaff
    14:23:35 deposited 4801..4820  6b0cc45350
    14:23:40 deposited 4821..4840  231788bc63
    14:23:45 deposited 4841..4860  fa9b765747
    14:23:50 deposited 4861..4880  9bbc37a6d5
    14:23:55 deposited 4881..4900  f32f65aff5
    14:24:00 deposited 4901..4920  9daf75055f
    14:24:06 deposited 4921..4940  feb5f88fb2
    14:24:11 deposited 4941..4960  bdb86c589f
    14:24:16 deposited 4961..4980  31b7cd5c39
    14:24:21 deposited 4981..5000  e3ca1fc3fa
    14:25:05 seed envelopes 1..20  083aaeff53
    14:25:16 seed envelopes 21..40  ed914dc863
    14:25:25 seed envelopes 41..60  a1302fbb08
    14:25:36 seed envelopes 61..80  448d9885c3
    14:25:51 seed envelopes 81..100  ff0c9d801f
    14:26:01 seed envelopes 101..118  5ce485a3f8
    14:26:05 seed fund 1..20  bbd8b5afdd
    14:26:11 seed fund 21..40  310835e53f
    14:26:15 seed fund 41..60  2ac8ab7159
    14:26:20 seed fund 61..80  5ed0b99f8d
    14:26:25 seed fund 81..100  6158c6a060
    14:26:30 seed fund 101..118  44ff73e297
    14:26:35 seed spend 1..20  16b2e177cc
    14:26:41 seed spend 21..40  7c4d3e6b23
    14:26:45 seed spend 41..60  d67944a8bf
    14:26:50 seed spend 61..80  aeeeb7c6d0
    14:26:56 seed spend 81..100  99d78b45d2
    14:27:01 seed spend 101..118  0c35c23fe0
    14:27:10 seed transfers 1..20  e457d90615
    14:27:21 seed transfers 21..40  9591ac1b9d
    14:27:30 seed transfers 41..60  391690bdc6
    14:27:37 seed transfers chunk at 60 failed: InsufficientBalance
    14:27:50 seed transfers 81..100  183b23515b
    14:28:00 seed transfers 101..120  dd25ea1360
    14:28:07 seed transfers chunk at 120 failed: InsufficientBalance
    14:28:20 seed transfers 141..160  766410b2ef
    14:28:31 seed transfers 161..180  219be9645a
    14:28:40 seed transfers 181..200  d23eab570b
    14:28:51 seed transfers 201..220  f46cd8eee7
    14:29:00 seed transfers 221..240  19450ae714
    14:29:11 seed transfers 241..260  adc67311a0
    14:29:20 seed transfers 261..280  1d08db5f8e
    14:29:30 seed transfers 281..300  1a345a9ea8
    14:29:40 seed transfers 301..320  cb5d790e08
    14:29:51 seed transfers 321..340  7094ae4cb6
    14:30:01 seed transfers 341..360  6dc17e0175
    14:30:11 seed transfers 361..380  8651fa7398
    14:30:26 seed transfers 381..400  59eabcc75f
    14:30:27 payroll chunk at 0 failed: InsufficientBalance
    14:30:35 payroll 21..26  f29edaa3f3
    14:30:36 done: 5000 seeded members, 394 txs; seeder spent 4502.28 XLM
