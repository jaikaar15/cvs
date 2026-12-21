// Shared robot contract between physics (MJCF + control) and visuals (VEX part assemblies).
// All lengths in metres, robot frame: origin on the floor under the chassis centre, +X = forward (intake end),
// +Y = robot's left, +Z = up. Every moving body has its own frame; visuals are authored in those same frames.
//
// MuJoCo naming (so the referee and renderer can find things):
//   bodies  robot:<id>:chassis | robot:<id>:arm | robot:<id>:wheel:<name> | robot:<id>:roller:<name> | robot:<id>:<mech>
//   geoms   robot:<id>:<anything>          (prefix "robot" = counts as touching a robot for scoring)
//   joints  robot:<id>:wheel:<name> | robot:<id>:arm | robot:<id>:roller:<name> | robot:<id>:<mech>
//           (+ a freejoint on the chassis; omni-wheel roller joints robot:<id>:wheel:<name>:r<k>)
//   actuators: same names as the joints they drive
//
// Mechanisms beyond the classic chassis / wheels / arm / rollers (RoboHive's arm linkage, cradle and slingshot
// carriage) are a tree of extra bodies (`mechanisms`), each with an optional hinge or slide joint (range, rubber-band
// spring, damping), an optional actuator bound to a command channel, plus joint couplings (`couplings`) that tie one
// joint to another (gear trains, a level-keeping cradle, a chain driving several sprockets).
export type V3 = [number, number, number];

/** Collision box: centre + half sizes, in the owning body's frame; optional pitch (degrees about +Y, + tips the box's
 *  +X end downward) for sloped members like arm rails. */
export interface BoxDef {
  pos: V3; half: V3; pitch?: number;
  /** Collision envelope only. The mass is already represented by the body's other boxes. */
  contactOnly?: boolean;
}

export interface MotorDef {
  /** output shaft rpm at full voltage after gearing (VEX IQ Smart Motor: 120 rpm free at the motor) */
  freeRpm: number;
  /** output stall torque in N·m after gearing (Smart Motor: ~0.414 N·m at the motor) */
  stallTorque: number;
}

/** RobotCommand fields an actuator can listen to. */
export type CommandChannel = 'left' | 'right' | 'arm' | 'intake' | 'aux' | 'aux2';

export interface WheelDef {
  name: string;
  /** wheel centre in chassis frame; axis is chassis Y */
  pos: V3;
  radius: number;
  width: number;
  side: 'left' | 'right';
  omni: boolean;
  /**
   * How an omni wheel is simulated (ignored for traction wheels):
   *  - 'slick' (default): a low-friction cylinder. Rolls and slides sideways, but can't transmit drive.
   *  - 'rollers': a hub carrying passive rollers (2 staggered rows of ellipsoids, each on its own hinge along the
   *    wheel's tangent). Full rolling traction, free sideways rolling, like the real wheel.
   */
  omniModel?: 'slick' | 'rollers';
  motor: MotorDef;
  mass: number;
}

/** Rubber band / spring on a joint: generalized force = -stiffness * (q - ref). Hinge: N·m/rad and degrees; slide: N/m
 *  and metres. A ref outside the joint range gives a preloaded band (e.g. ref < 0 on a slide whose stop is at 0). */
export interface JointSpringDef {
  stiffness: number; ref: number;
  /** rubber bands that go slack: pull only on one side of `ref` (toward it), nothing past it. Applied by
   *  RobotController (MuJoCo's own joint springs are linear both ways). */
  slack?: boolean;
}

export interface ArmDef {
  /** pivot in chassis frame; arm frame origin = pivot, arm axis = chassis Y. Arm angle 0 = stowed/start pose. */
  pivot: V3;
  /** joint range in degrees (positive = raises the front of the arm) */
  range: [number, number];
  boxes: BoxDef[];
  mass: number;
  motor: MotorDef;
  /** hinge axis in the chassis frame (default [0, -1, 0]: + raises the arm's +X end). RoboHive's arm folds back over
   *  the robot and swings up and forward, so + about +Y raises it. */
  axis?: V3;
  /** rubber-band assist on the arm joint */
  spring?: JointSpringDef;
  /** joint damping (N·m·s/rad), default 0.01 */
  damping?: number;
  /** degrees from the [bottom, top] stop over which a driven arm slows down (default: robotControl ARM_HOLD.softZone at
   *  both ends). 0 at the top lets the arm slam its top stop (RoboHive throws the bag off the cradle that way). */
  softZoneDeg?: [number, number];
}

export interface RollerDef {
  name: string;
  /** which body the roller is mounted on: 'chassis', 'arm' or a mechanism body name */
  on: string;
  /** roller centre in that body's frame; axis is Y */
  pos: V3;
  /** cylinder radius, or the flap tip radius of a paddle wheel */
  radius: number;
  length: number;
  /** omitted = no actuator of its own (e.g. a sprocket turned by a coupling to another roller) */
  motor?: MotorDef;
  /** command channel of its motor (default 'intake') */
  channel?: CommandChannel;
  /** paddle wheel: `count` flat flaps (thickness `thick`) radiating from `hub` to `radius`, instead of a solid
   *  cylinder (the hub itself has no collision). Flaps are compliant like rubber flaps. */
  paddles?: { count: number; thick: number; hub: number };
  /** extra-compliant contact (long flexible flaps / chain paddles) instead of the default roller stiffness */
  soft?: boolean;
  mass?: number;
}

export interface MechJointDef {
  type: 'hinge' | 'slide';
  /** axis in the body frame. Default for hinges: -Y (+ raises the front, like the arm); slides need an axis. */
  axis?: V3;
  /** limits: degrees for hinges, metres for slides */
  range?: [number, number];
  spring?: JointSpringDef;
  /** N·m·s/rad or N·s/m (default 0.005) */
  damping?: number;
  /** extra armature (kg·m² or kg); motor-driven joints already get the reflected rotor inertia */
  armature?: number;
  /** stiffer (or softer) joint-limit contact than the default: MuJoCo solreflimit [timeconst, dampratio] */
  solrefLimit?: [number, number];
  /** a winch catapult's extra damping (N·m·s/rad) while its tray holds no bag: the bands and pivot friction that stop
   *  an emptied arm swinging after a shot, without slowing the throw itself */
  emptyDamping?: number;
}

export interface MechActuatorDef {
  channel: CommandChannel;
  /** geared motor at the joint (hinge) or at the spool/pinion (slide) */
  motor: MotorDef;
  /** slides: spool / pinion radius (m) turning the motor's torque and speed into force and linear speed. Winch on a
   *  hinge: spool radius / lever arm of the string about the hinge (rad of joint per rad of spool). */
  spool?: number;
  /**
   * 'motor' (default): Smart Motor on the joint; on the 'arm' channel it uses the arm hold mode when released.
   * 'winch': a string wound on a spool. It can only pull toward + (wind), never push. Channel value > 0 winds;
   *   released (0) the motor brakes the spool, so the string holds the joint where it is (a one-way stop); < 0
   *   releases the spool (string goes slack, springs fire the mechanism) until the next wind. Slide or hinge.
   * 'pneumatic': a cylinder on a valve. Channel value > 0 extends, < 0 retracts, 0 keeps the last state; it pushes
   *   with a constant torque (motor.stallTorque) the whole time, so a claw keeps squeezing what it grips.
   */
  kind?: 'motor' | 'winch' | 'pneumatic';
  /** pneumatic: sign of the joint torque while extended (retracted pushes the other way); default +1 */
  sign?: 1 | -1;
  /** pneumatic: valve state at the start (+1 extended, -1 retracted); default -1 */
  startState?: 1 | -1;
  /** winch: start fully wound (the joint is authored at its wound end), e.g. a catapult that starts cocked */
  startWound?: boolean;
  /** A slide winch with a flexible tray back. Index into the body's collision boxes, maximum
   *  sheet deflection and length of the stop zone (m), viscous drag on the paying-out spool (N·s/m). */
  slideRelease?: { wallBox: number; flex: number; stopZone: number; payoutDrag: number };
}

export interface MechBodyDef {
  /** body / joint / actuator name after `robot:<id>:` */
  name: string;
  /** 'chassis', 'arm' or an earlier mechanism body */
  parent: string;
  /** body origin (= joint anchor) in the parent frame, in the start pose */
  pos: V3;
  /** body frame pitch relative to the parent (degrees about +Y, + tips +X down), default 0 */
  pitch?: number;
  /** omitted = welded to the parent */
  joint?: MechJointDef;
  boxes: BoxDef[];
  mass: number;
  actuator?: MechActuatorDef;
  /** contact surface of the body's boxes: 'structure' (beams, default), 'plastic' (polycarbonate sheet), 'slick'
   *  (polished polycarbonate a bag slides off easily) or 'pad' (a claw pad the bag squashes around: soft and grippy) */
  surface?: 'structure' | 'plastic' | 'slick' | 'pad';
}

/** Joint coupling (gear train, chain, level-keeping linkage): q[joint] = ratio * q[to] (same units as the joints:
 *  radians or metres), plus optional higher-order terms poly = [c2, c3, c4] (q[joint] += c2 q^2 + c3 q^3 + c4 q^4) for
 *  non-linear linkages. Names are joint names after `robot:<id>:` (e.g. 'cradle', 'arm', 'roller:c2'). */
export interface CouplingDef { joint: string; to: string; ratio: number; poly?: [number, number, number] }

export interface RobotPhysicsSpec {
  id: string;
  /** collision boxes of the chassis in chassis frame */
  chassis: { boxes: BoxDef[]; mass: number };
  wheels: WheelDef[];
  arm?: ArmDef;
  rollers: RollerDef[];
  /** extra moving bodies (tree under the chassis / arm), see MechBodyDef */
  mechanisms?: MechBodyDef[];
  couplings?: CouplingDef[];
  /** intake command used while the driver's intake command is 0 (e.g. 1 = the conveyor always runs inward);
   *  RobotController applies it only while `autoIntake` is on */
  intakeDefault?: number;
  /** Player steering scale, applied before arcade mixing. */
  steeringScale?: number;
  /** The winch re-arms (winds back down) automatically this long after every release, in seconds. */
  autoLoadDwell?: number;
  /** XG's hinged catapult uses the arm velocity at the bag's seat on release. */
  cleanLaunch?: boolean;
  /** with cleanLaunch on a hinge: the height (m) above the throwing body's origin, along its local z, at which the bag
   *  is launched. A real bag lies squashed flat on the tray; the sim bag's rigid plates sit higher or lower from one load
   *  to the next, and on a steep lob that height alone swings the throw by inches. */
  launchSeat?: number;
  /** Farthest position of the seated bag centre along the tray's local X axis (m). */
  maxLaunchRadius?: number;
  /** Two motors through a pair of differentials share the 'arm' and 'aux' jobs (XG's PTO): the driver's arm and aux
   *  commands become motor A = arm - aux, B = arm + aux (each limited to full power), and the outputs get
   *  arm = (A + B) / 2, aux = (B - A) / 2. One job alone gets both motors; doing both at once shares them. */
  differentialPto?: boolean;
  /** A pneumatic gate that decides where a fired winch mechanism stops (XG's L4 blocker): while `gate` is extended
   *  the winch releases to `extendedDeg`, retracted to `retractedDeg` (joint degrees of the winch's hinge). */
  winchGate?: { winch: string; gate: string; extendedDeg: number; retractedDeg: number;
    /** Extent of the support sheet from the tray origin along local X (m). */
    sheetEnd?: number;
    /** Clearance (m) at the end plate when the bag releases at the full swing stop. */
    extendedSeatInset?: number };
  /** A claw holding a floppy bean bag (XG): the real bag squishes into the jaws, but the sim's bag is three rigid
   *  plates the pads can only pinch at an edge. While every jaw's cylinder is extended and the jaws all touch the same
   *  bag, that bag is held at the pose it had relative to `holder` when gripped (a stiff spring-damper on its centre,
   *  capped at `maxForce` N, with the reaction on the holder), until the claw opens or it loses the jaws. */
  gripAssist?: { jaws: string[]; holder: 'arm' | string; stiffness: number; damping: number; maxForce: number;
    /** Restore solid pad contacts once both opening jaws reach this angle. */
    releaseDeg?: number;
    /** the pose the jaws squeeze a bag into (holder frame: position m, quaternion w x y z); the held pose eases there
     *  from where the bag was caught, as a real bag centres and straightens between closing pads */
    seat?: { pos: number[]; quat: number[] } };
  /** suggested arm angles (degrees) for the one-button presets, overriding ones computed from the arm boxes */
  armPresetsDeg?: Partial<Record<'stow' | 'L1' | 'L2' | 'L3' | 'top', number>>;
  /** bodies with no collision that only exist so visuals have a frame are not needed: visuals attach to the above */
}

/** Per-frame commands from the driver mapping, all in [-1, 1]. */
export interface RobotCommand {
  left: number;   // left drive voltage fraction
  right: number;  // right drive
  arm: number;    // arm motor (+ raises)
  intake: number; // rollers (+ = intake / collect, - = outtake)
  /** extra mechanism (E-Up = +1, E-Down = -1), e.g. RoboHive's slingshot winch: + winds, - releases/fires */
  aux?: number;
  /** second extra mechanism, set by the runner (e.g. XG's L3 / L4 gate valve: + extends, - retracts) */
  aux2?: number;
}
