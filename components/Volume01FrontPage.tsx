import Link from "next/link";
import { VOLUME01_MEMBERSHIP_COPY } from "../lib/rewards/volume01-membership-copy";
import styles from "./Volume01FrontPage.module.css";

const features = [
  { label:"HoopFeed", description:"Find basketball conversations. Sign in to see what your account can access.", href:"/feed" },
  { label:"Global directory", description:"Explore teams, leagues and basketball people across countries.", href:"/directory" },
  { label:"Pre-Sign Check", description:"Research a team and prepare questions before your next contract.", href:"/pre-sign" },
] as const;

/** Editorial front page, not a feature-availability or membership verdict. */
export default function Volume01FrontPage() {
  return <section className={styles.section} aria-labelledby="volume01-front-title">
    <div className={styles.masthead}>
      <p className={styles.kicker}>WHAT’S NEW</p>
      <Link href="/rewards" className={styles.detailsLink}>
        <h2 id="volume01-front-title">Volume 01 <span>Tip-Off</span></h2>
        <span className={styles.detailsAction}>View season details <span aria-hidden="true">↗</span></span>
      </Link>
      <p>The first HoopCheck season is taking shape. Find your starting point in HoopCheck.</p>
      <p>{VOLUME01_MEMBERSHIP_COPY.teaser}</p>
      <Link href="/membership" className={`btn ${styles.membershipLink}`}>{VOLUME01_MEMBERSHIP_COPY.action}</Link>
    </div>
    <ul className={styles.features}>
      {features.map(({ label, description, href }) => <li key={href}><Link href={href}>
        <strong>{label}</strong><span>{description}</span><span aria-hidden="true" className={styles.arrow}>↗</span>
      </Link></li>)}
    </ul>
    <p className={styles.preview}><strong>Season preview:</strong> HoopStreak check-ins, HoopPoints and HoopPass rewards are planned for Volume 01. HoopReels and new Fan Group tools are still in rollout preparation.</p>
  </section>;
}
