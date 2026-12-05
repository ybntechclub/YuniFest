export interface CoordinatorPair {
  id: string;
  event: string;
  studentCoordinator: string;
  studentPhone: string;
  facultyCoordinator: string;
  divisionNumber: number;
  roleNote?: string;
  isHead?: boolean;
  crewMembers?: string[];
}

export const OFFICIAL_COORDINATORS: CoordinatorPair[] = [
  {
    id: "tech-registration-head",
    divisionNumber: 1,
    event: "Technical & Registration Head",
    studentCoordinator: "Satyam Kumar",
    studentPhone: "9905336808",
    facultyCoordinator: "University Technical Directorate",
    roleNote: "Platform Architecture, Registration Infrastructure & Live Systems",
    isHead: true,
    crewMembers: ["Sachin K.", "Sachin V.", "Pawan K."],
  },
  {
    id: "dance",
    divisionNumber: 2,
    event: "Dance Competition",
    studentCoordinator: "Antara Chakraborty",
    studentPhone: "62997 61602",
    facultyCoordinator: "Dr. Sheetal Oraon",
    roleNote: "Solo, Duo & Group Staging",
  },
  {
    id: "singing",
    divisionNumber: 2,
    event: "Singing Competition",
    studentCoordinator: "Varshana Chatterjee",
    studentPhone: "74880 06140",
    facultyCoordinator: "Dr. Madhumati Mam",
    roleNote: "Classical, Bollywood & Acoustic Vocals",
  },
  {
    id: "treasure-hunting",
    divisionNumber: 3,
    event: "Treasure Hunting",
    studentCoordinator: "Agrani Shrivastava",
    studentPhone: "90312 74903",
    facultyCoordinator: "Dr. Sapna Kasari",
    roleNote: "Campus-Wide Expedition & Clue Tracking",
  },
  {
    id: "food-fest",
    divisionNumber: 4,
    event: "Food Fest & Departmental Stalls",
    studentCoordinator: "Meenu Mahto",
    studentPhone: "62969 82899",
    facultyCoordinator: "Dr. Rachna Kumari",
    roleNote: "Total: 1 Food Stall per Department • 5 Members Per Stall • ₹399 Per Member Pass",
  },
  {
    id: "gaming",
    divisionNumber: 5,
    event: "Gaming (BGMI & Free Fire)",
    studentCoordinator: "Rounak Dubey",
    studentPhone: "99551 02674",
    facultyCoordinator: "Neha Lakra Mam",
    roleNote: "Tactical LAN Esports & Stream Management",
  },
  {
    id: "mimicry-standup",
    divisionNumber: 6,
    event: "Mimicry & Standup Comedy",
    studentCoordinator: "Astha Kachhap",
    studentPhone: "62044 01267",
    facultyCoordinator: "Abhilasha Mam",
    roleNote: "Theatrical Voice Impressions & Mic Comedy",
  },
  {
    id: "model-representation",
    divisionNumber: 7,
    event: "Model Representation & Poster Making",
    studentCoordinator: "Shreya Shukla",
    studentPhone: "98355 38299",
    facultyCoordinator: "Dr. Asha Puran Mam",
    roleNote: "Theme: Indian Knowledge System (IKS) — Working Models",
    crewMembers: ["Supriya", "Nayan"],
  },
  
  {
    id: "face-painting",
    divisionNumber: 9,
    event: "Face Painting & Tattoo Making",
    studentCoordinator: "Banisha Kumari",
    studentPhone: "98355 24791",
    facultyCoordinator: "Mrs. Pinky Kumari",
    roleNote: "Live Body Art, Creative Tattooing & Thematic Expressions",
    crewMembers: ["Shruti", "Shreya"],
  },
  {
    id: "ramp-walk",
    divisionNumber: 8,
    event: "Ramp Walk / Fashion Show",
    studentCoordinator: "Megha Kumari",
    studentPhone: "95705 07109",
    facultyCoordinator: "Namrata Mam",
    roleNote: "Themes: Waste to Wow & Divas and Beasts (No Max Seat)",
  },
  {
    id: "craft-workshop",
    divisionNumber: 10,
    event: "Creative craft workshop",
    studentCoordinator: "Sanjana Kumari",
    studentPhone: "81145 19243",
    facultyCoordinator: "Preeti Soni Mam",
    roleNote: "Sustainable Arts & Design Masterclasses",
  },
  {
    id: "quiz",
    divisionNumber: 11,
    event: "Buzzer Round Quiz",
    studentCoordinator: "Kamil Hussain",
    studentPhone: "99341 21209",
    facultyCoordinator: "Dr. Subhashish Sinha",
    roleNote: "Topic: Current Affairs • 5 Members/Team • Max 10 Teams",
  },
  {
    id: "reel-competition",
    divisionNumber: 12,
    event: "Reel Competition",
    studentCoordinator: "Megha Kumari",
    studentPhone: "95705 07109",
    facultyCoordinator: "Dr. Asha Puran Mam",
    roleNote: "Short Form Cinematics & Backstage Highlights",
  },
];
