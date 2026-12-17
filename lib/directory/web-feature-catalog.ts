import { gameSchedulePublished } from "../../lib/game-schedule/release.ts";
export type FeatureCategory = {title:string;description:string;href:string;icon:string;color:string;group:string;access?:string};
export const categories: FeatureCategory[] = [
  { title: "Professional Teams", description: "Follow your team and explore first-hand feedback.", href: "/teams", icon: "T", color: "#FF5A1F", group: "Teams" },
  { title: "Women's Basketball", description: "Follow women's teams and explore first-hand feedback.", href: "/womens", icon: "W", color: "#db2777", group: "Teams" },
  { title: "Coaches", description: "Research coaches through first-hand reviews.", href: "/coaches", icon: "C", color: "#2563eb", group: "People" },
  { title: "Agents & Scouts", description: "Find public basketball agent and scout profiles, with clear identity-check labels.", href: "/agents", icon: "A", color: "#f97316", group: "People" },
  { title: "Basketball Creators", description: "Explore opt-in media, podcasters, trainers and basketball storytellers.", href: "/creators", icon: "▶", color: "#0d9488", group: "People" },
  { title: "Find Players", description: "Search for players by username and discover public profiles.", href: "/players", icon: "P", color: "#7c3aed", group: "People" },
  { title: "Leagues & Competitions", description: "Browse national and international leagues.", href: "/leagues", icon: "L", color: "#059669", group: "Competitions" },
  { title: "Reviews & Analytics", description: "Read published reviews and team feedback.", href: "/reviews", icon: "★", color: "#d97706", group: "Feedback" },
  { title: "Alerts & Notifications", description: "Keep up with account and basketball updates.", href: "/notifications", icon: "!", color: "#0891b2", group: "Tools" },
];

export const featureCategories: FeatureCategory[] = [
  ...(gameSchedulePublished?[{
    "title": "Game Schedule",
    "description": "Upcoming games, fixtures and game chat",
    "href": "/live-games",
    "icon": "G",
    "color": "#FF5A1F",
    "group": "Games"
  }]:[]),
  {
    "title": "HoopFeed",
    "description": "Basketball posts and community",
    "href": "/feed",
    "icon": "F",
    "color": "#FF5A1F",
    "group": "Community",
    "access": "member"
  },
  {
    "title": "HoopChat",
    "description": "Messages and requests",
    "href": "/messages",
    "icon": "C",
    "color": "#FF5A1F",
    "group": "Community",
    "access": "member"
  },
  {
    "title": "HoopGroups",
    "description": "Basketball communities",
    "href": "/hoopgroups",
    "icon": "G",
    "color": "#FF5A1F",
    "group": "Community",
    "access": "member"
  },
  {
    "title": "Connections",
    "description": "People and teams you follow",
    "href": "/connections",
    "icon": "C",
    "color": "#FF5A1F",
    "group": "Community",
    "access": "network"
  },
  {
    "title": "HoopReels",
    "description": "Video browsing and rollout status",
    "href": "/reels",
    "icon": "R",
    "color": "#FF5A1F",
    "group": "Media",
    "access": "member"
  },
  {
    "title": "Creator Studio",
    "description": "Manage your creator showcase",
    "href": "/creator-studio",
    "icon": "C",
    "color": "#FF5A1F",
    "group": "Media",
    "access": "member"
  },
  {
    "title": "Creator Studio · Reels",
    "description": "Submit videos for moderation",
    "href": "/creator-studio?section=reels",
    "icon": "R",
    "color": "#FF5A1F",
    "group": "Media",
    "access": "reel"
  },
  {
    "title": "Pre-Sign Check",
    "description": "Contract and club research",
    "href": "/pre-sign",
    "icon": "P",
    "color": "#FF5A1F",
    "group": "Career & Trust",
    "access": "player"
  },
  {
    "title": "Trust Index",
    "description": "Explore team trust and reliability",
    "href": "/trust-index",
    "icon": "T",
    "color": "#FF5A1F",
    "group": "Career & Trust"
  },
  {
    "title": "Scam Alerts",
    "description": "Player safety and suspicious offers",
    "href": "/scam-alerts",
    "icon": "!",
    "color": "#FF5A1F",
    "group": "Career & Trust"
  },
  {
    "title": "Career Passport",
    "description": "Your career profile",
    "href": "/profile#career-passport",
    "icon": "P",
    "color": "#FF5A1F",
    "group": "Career & Trust",
    "access": "player"
  },
  {
    "title": "Career History & Claims",
    "description": "Private career history and affiliation claims",
    "href": "/career-history",
    "icon": "H",
    "color": "#FF5A1F",
    "group": "Career & Trust",
    "access": "career"
  },
  {
    "title": "Verification Center",
    "description": "Professional identity and career verification",
    "href": "/verification",
    "icon": "V",
    "color": "#FF5A1F",
    "group": "Career & Trust",
    "access": "professional"
  },
  {
    "title": "Player Market",
    "description": "Recruitment access and availability",
    "href": "/player-market",
    "icon": "M",
    "color": "#FF5A1F",
    "group": "Recruitment",
    "access": "market"
  },
  {
    "title": "Coach Placement",
    "description": "Coaching opportunities",
    "href": "/coach-placement",
    "icon": "C",
    "color": "#FF5A1F",
    "group": "Recruitment",
    "access": "coach"
  },
  {
    "title": "Agent Studio",
    "description": "Agent and scout showcase",
    "href": "/agent-studio",
    "icon": "A",
    "color": "#FF5A1F",
    "group": "Recruitment",
    "access": "agent"
  },
  {
    "title": "Agents HQ",
    "description": "Agent and scout workspace",
    "href": "/agents-hq",
    "icon": "A",
    "color": "#FF5A1F",
    "group": "Workspaces",
    "access": "agent"
  },
  {
    "title": "Team HQ",
    "description": "Club management workspace",
    "href": "/team-dashboard",
    "icon": "T",
    "color": "#FF5A1F",
    "group": "Workspaces",
    "access": "team"
  },
  {
    "title": "Fan HQ",
    "description": "Follow your teams and games",
    "href": "/team-hub",
    "icon": "F",
    "color": "#FF5A1F",
    "group": "Workspaces",
    "access": "fan"
  },
  {
    "title": "Arena Check-in",
    "description": "Attendance and venue eligibility",
    "href": "/arena-checkin",
    "icon": "A",
    "color": "#FF5A1F",
    "group": "Games",
    "access": "arena"
  },
  {
    "title": "Travel Mode",
    "description": "Basketball discovery by country",
    "href": "/travel-mode",
    "icon": "T",
    "color": "#FF5A1F",
    "group": "Tools",
    "access": "member"
  },
  {
    "title": "Watchlist",
    "description": "Saved teams, leagues and coaches",
    "href": "/watchlist",
    "icon": "W",
    "color": "#FF5A1F",
    "group": "Tools",
    "access": "member"
  },
  {
    "title": "HoopCheck Intelligence",
    "description": "Guidance for basketball research and safety",
    "href": "/search",
    "icon": "I",
    "color": "#FF5A1F",
    "group": "Tools",
    "access": "intelligence"
  },
  {
    "title": "Profile & Account",
    "description": "Profile, settings and private workspaces",
    "href": "/account",
    "icon": "A",
    "color": "#FF5A1F",
    "group": "Account",
    "access": "member"
  },
  {
    "title": "Membership",
    "description": "Plans and subscription management",
    "href": "/membership",
    "icon": "M",
    "color": "#FF5A1F",
    "group": "Account"
  },
  {
    "title": "Business Opportunities",
    "description": "Sponsorship, ambassador and partnership inquiries",
    "href": "/business-opportunities",
    "icon": "B",
    "color": "#FF5A1F",
    "group": "Account"
  },
  {
    "title": "Privacy Center",
    "description": "Data export and deletion requests",
    "href": "/privacy-center",
    "icon": "P",
    "color": "#FF5A1F",
    "group": "Account",
    "access": "member"
  },
  {
    "title": "FAQ & HoopBot",
    "description": "Help, guidance and support",
    "href": "/support",
    "icon": "?",
    "color": "#FF5A1F",
    "group": "Account"
  }
];
export const workspaceCategories: FeatureCategory[] = [
  {title:"Owner HQ",description:"Private owner workspace",href:"/owner-hq",icon:"O",color:"#FF5A1F",group:"Workspaces",access:"owner"},
  {title:"Ambassador HQ",description:"Ambassador workspace",href:"/ambassador-hq",icon:"A",color:"#FF5A1F",group:"Workspaces",access:"ambassador"},
  {title:"Admin Control Center",description:"Authorized staff and moderation tools",href:"/admin/directory",icon:"S",color:"#FF5A1F",group:"Workspaces",access:"staff"},
];
export function canDiscover(access:string|undefined,role:string,marketAvailable=false){
  if(!access)return true;
  if(access==="intelligence")return process.env.NEXT_PUBLIC_HOOPCHECK_INTELLIGENCE_ENABLED==="true";
  if(!role)return false;
  switch(access){
    case "member":return true;
    case "network":return ["player","agent","scout"].includes(role);
    case "player":return role==="player";
    case "professional":return role==="player"||role==="coach";
    case "career":return role==="player"&&process.env.NEXT_PUBLIC_HOOPCHECK_CAREER_CLAIMS_ENABLED==="true";
    case "reel":return role==="player"&&process.env.NEXT_PUBLIC_HOOPCHECK_REEL_SUBMISSIONS_ENABLED==="true";
    case "market":return marketAvailable&&["player","coach","agent","scout","manager"].includes(role);
    case "coach":return role==="coach";
    case "agent":return role==="agent"||role==="scout";
    case "team":return ["coach","manager","club_admin"].includes(role);
    case "fan":return role==="fan";
    case "arena":return ["player","fan"].includes(role);
    default:return false;
  }
}

