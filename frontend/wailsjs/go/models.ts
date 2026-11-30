export namespace brew {
	
	export class BrewPackage {
	    name: string;
	    version: string;
	    kind: string;
	
	    static createFrom(source: any = {}) {
	        return new BrewPackage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.version = source["version"];
	        this.kind = source["kind"];
	    }
	}
	export class SearchResult {
	    formulae: BrewPackage[];
	    casks: BrewPackage[];
	
	    static createFrom(source: any = {}) {
	        return new SearchResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.formulae = this.convertValues(source["formulae"], BrewPackage);
	        this.casks = this.convertValues(source["casks"], BrewPackage);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Status {
	    available: boolean;
	    manager: string;
	    path: string;
	    version: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.available = source["available"];
	        this.manager = source["manager"];
	        this.path = source["path"];
	        this.version = source["version"];
	        this.error = source["error"];
	    }
	}

}

export namespace main {
	
	export class BuildInfo {
	    version: string;
	    buildNumber: string;
	    buildTime: string;
	    platform: string;
	    arch: string;
	
	    static createFrom(source: any = {}) {
	        return new BuildInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.buildNumber = source["buildNumber"];
	        this.buildTime = source["buildTime"];
	        this.platform = source["platform"];
	        this.arch = source["arch"];
	    }
	}
	export class SessionInfo {
	    id: string;
	    kind: string;
	    title: string;
	    shell: string;
	    cwd: string;
	    command: string;
	    status: string;
	    createdAt: number;
	
	    static createFrom(source: any = {}) {
	        return new SessionInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.kind = source["kind"];
	        this.title = source["title"];
	        this.shell = source["shell"];
	        this.cwd = source["cwd"];
	        this.command = source["command"];
	        this.status = source["status"];
	        this.createdAt = source["createdAt"];
	    }
	}

}

export namespace terminal {
	
	export class AgentToolStatus {
	    kind: string;
	    name: string;
	    binary: string;
	    available: boolean;
	    path: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentToolStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.name = source["name"];
	        this.binary = source["binary"];
	        this.available = source["available"];
	        this.path = source["path"];
	    }
	}

}

