/**
 * Official Open Tournaments (公開比賽體系)
 * G0 City Open -> G1 National Open -> G2 Asian Open -> G4 World Grand Prix
 */

export const OPEN_TOURNAMENTS = [
  {
    id: 'city_open_g0',
    name: '台北城市公開賽',
    grade: 'G0 公開賽',
    venue: '台北和平籃球館',
    bracketSize: 4,
    unlockRankPoints: 0,
    rulesConfig: {
      roundDurationSec: 60,
      trunkPssThreshold: 28,
      headPssThreshold: 18,
      punchThreshold: 24,
    },
    rewards: {
      championXp: 160,
      championRank: 110,
      runnerUpXp: 90,
      runnerUpRank: 55,
      medalTitle: '城市公開賽金牌',
    },
    seedPool: ['lin_xiaoyu', 'chen_coach', 'yu_geshou', 'kong_weian', 'pan_kemi', 'zhong_enning', 'wu_ting', 'zhang_wei'],
    description: '開放各級道館選手自由報名的 4 強單敗淘汰賽，電子護具門檻親民，適合測試實戰節奏！',
  },
  {
    id: 'national_open_g1',
    name: '全國跆拳道公開錦標賽',
    grade: 'G1 全國賽',
    venue: '高雄巨蛋體育館',
    bracketSize: 8,
    unlockRankPoints: 90,
    rulesConfig: {
      roundDurationSec: 75,
      trunkPssThreshold: 31,
      headPssThreshold: 20,
      punchThreshold: 26,
    },
    rewards: {
      championXp: 280,
      championRank: 200,
      runnerUpXp: 150,
      runnerUpRank: 100,
      medalTitle: '全國公開賽冠軍',
    },
    seedPool: ['ruan_yunhan', 'chen_yale', 'huang_jingxuan', 'li_chenwei', 'pan_guanyi', 'pan_yikai', 'zheng_kexin', 'chen_yuxiang', 'su_yuna', 'kuo_heng'],
    description: '全國 8 強單敗淘汰制，各校隊與國訓選手齊聚，三戰兩勝考驗體能與戰術。',
  },
  {
    id: 'asian_open_g2',
    name: '亞洲跆拳道公開賽 (Asian Open)',
    grade: 'G2 洲際賽',
    venue: '首爾奧林匹克公園手球館',
    bracketSize: 8,
    unlockRankPoints: 260,
    rulesConfig: {
      roundDurationSec: 90,
      trunkPssThreshold: 33,
      headPssThreshold: 21,
      punchThreshold: 27,
    },
    rewards: {
      championXp: 450,
      championRank: 320,
      runnerUpXp: 240,
      runnerUpRank: 160,
      medalTitle: 'G2 亞洲公開賽金牌',
    },
    seedPool: ['su_yuna', 'kuo_heng', 'park_minho', 'kim_seojin', 'reza_karimi', 'somchai_thai', 'elena_spain'],
    description: 'WT G2 國際積分公開賽！韓國與伊朗名將雲集，每回合 90 秒正規大賽規格。',
  },
  {
    id: 'world_grand_prix_g4',
    name: '世界跆拳道大獎賽總決賽 (Grand Prix)',
    grade: 'G4 頂級賽事',
    venue: '曼徹斯特世界競技場',
    bracketSize: 8,
    unlockRankPoints: 550,
    rulesConfig: {
      roundDurationSec: 90,
      trunkPssThreshold: 35,
      headPssThreshold: 22,
      punchThreshold: 28,
    },
    rewards: {
      championXp: 700,
      championRank: 500,
      runnerUpXp: 360,
      runnerUpRank: 250,
      medalTitle: '世界大獎賽總冠軍',
    },
    seedPool: ['park_minho', 'kim_seojin', 'reza_karimi', 'amir_hosseini', 'lucas_vermeer', 'lee_taehyun', 'elena_spain'],
    description: '最高殿堂 G4 公開總決賽！電子護具門檻極高，唯有精準反擊與完美距離控制能奪金。',
  },
];
