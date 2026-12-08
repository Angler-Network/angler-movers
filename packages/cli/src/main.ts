#!/usr/bin/env node
import { loadConfig } from '@angler-movers/core';

const config = loadConfig();
console.log(`angler-movers: ${config.demoMode ? 'demo mode (fixtures)' : 'live mode'}`);
