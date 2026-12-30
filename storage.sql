CREATE TABLE "maps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text DEFAULT 'Untitled map' NOT NULL,
	"projection" text DEFAULT 'equalEarth' NOT NULL,
	"theme" text DEFAULT 'unBlue' NOT NULL,
	"tier" text DEFAULT '100M' NOT NULL,
	"show_dggs" boolean DEFAULT false NOT NULL,
	"show_tissot" boolean DEFAULT false NOT NULL,
	"show_graticule" boolean DEFAULT false NOT NULL,
	"show_cities" boolean DEFAULT false NOT NULL,
	"show_landmarks" boolean DEFAULT false NOT NULL,
	"show_physical" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "markers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"map_id" uuid NOT NULL,
	"name" text NOT NULL,
	"lon" real NOT NULL,
	"lat" real NOT NULL,
	"kind" text DEFAULT 'point' NOT NULL,
	"color" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "routes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"map_id" uuid NOT NULL,
	"name" text NOT NULL,
	"coordinates" jsonb NOT NULL,
	"color" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "markers" ADD CONSTRAINT "markers_map_id_maps_id_fk" FOREIGN KEY ("map_id") REFERENCES "public"."maps"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "routes" ADD CONSTRAINT "routes_map_id_maps_id_fk" FOREIGN KEY ("map_id") REFERENCES "public"."maps"("id") ON DELETE cascade ON UPDATE no action;
