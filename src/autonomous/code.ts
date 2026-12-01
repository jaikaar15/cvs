import { validateRoutine, type Command, type Routine } from './model';

/** Small VEX-style command language. It never evaluates JavaScript or Python. */
export function compileCode(source: string, metadata: Routine): Routine {
  const commands: Command[] = [];
  for (const [index, raw] of source.split('\n').entries()) {
    const line = raw.replace(/(?:#|\/\/).*$/, '').trim();
    if (!line) continue;
    try {
      const match = /^(\w+)\((.*)\);?$/.exec(line);
      if (!match) throw new Error('Use one command call per line, such as drive_for(8).');
      const args = match[2].trim() ? match[2].split(',').map(v => JSON.parse(v.trim())) : [];
      const count = (min: number, max = min) => { if (args.length < min || args.length > max) throw new Error(`Expected ${min === max ? min : `${min}–${max}`} arguments.`); };
      let command: Command;
      switch (match[1]) {
        case 'drive_for': count(1, 2); command = { kind: 'drive', inches: args[0], timeout: args[1] ?? 5 }; break;
        case 'turn_to': count(1, 2); command = { kind: 'turn', degrees: args[0], timeout: args[1] ?? 5 }; break;
        case 'set_speed': count(1); command = { kind: 'speed', fraction: args[0] }; break;
        case 'intake': count(1); command = { kind: 'intake', direction: args[0] }; break;
        case 'arm_to': count(1, 2); command = { kind: 'arm', preset: args[0], timeout: args[1] ?? 5 }; break;
        case 'wait': count(1); command = { kind: 'wait', seconds: args[0] }; break;
        case 'wait_for_bag': count(0, 1); command = { kind: 'possession', timeout: args[0] ?? 5 }; break;
        case 'wind': case 'fire': case 'stm': count(0, 1); command = { kind: match[1], timeout: args[0] ?? 5 }; break;
        default: throw new Error(`Unknown command ${match[1]}.`);
      }
      validateRoutine({ ...metadata, commands: [command] });
      commands.push(command);
    } catch (error) { throw new Error(`Line ${index + 1}: ${(error as Error).message}`); }
  }
  if (!commands.length) throw new Error('Write at least one command.');
  return validateRoutine({ ...metadata, commands });
}

export function formatCode(commands: Command[]): string {
  return commands.map(c => {
    switch (c.kind) {
      case 'drive': return `drive_for(${c.inches}, ${c.timeout})`;
      case 'turn': return `turn_to(${c.degrees}, ${c.timeout})`;
      case 'speed': return `set_speed(${c.fraction})`;
      case 'intake': return `intake(${c.direction})`;
      case 'arm': return `arm_to(${JSON.stringify(c.preset)}, ${c.timeout})`;
      case 'wait': return `wait(${c.seconds})`;
      case 'possession': return `wait_for_bag(${c.timeout})`;
      default: return `${c.kind}(${c.timeout})`;
    }
  }).join('\n');
}
