import Coordinate from 'jsts/org/locationtech/jts/geom/Coordinate.js';
import GeometryFactory from 'jsts/org/locationtech/jts/geom/GeometryFactory.js';
import Location from 'jsts/org/locationtech/jts/geom/Location.js';
import PrecisionModel from 'jsts/org/locationtech/jts/geom/PrecisionModel.js';
import InteriorPointArea from 'jsts/org/locationtech/jts/algorithm/InteriorPointArea.js';
import SimplePointInAreaLocator from 'jsts/org/locationtech/jts/algorithm/locate/SimplePointInAreaLocator.js';
import ArrayList from 'jsts/java/util/ArrayList.js';
import GeometryNoder from 'jsts/org/locationtech/jts/noding/snapround/GeometryNoder.js';
import Polygonizer from 'jsts/org/locationtech/jts/operation/polygonize/Polygonizer.js';
import UnaryUnionOp from 'jsts/org/locationtech/jts/operation/union/UnaryUnionOp.js';
import type { MultiPolygon, Polygon } from 'polygon-clipping';
import type { Vec } from './geometry';

const factory = new GeometryFactory();
// Treat subpixel floating-point noise from the saved polar points as coincident.
const precision = new PrecisionModel(1e9);
const coordinates = (points: Vec[]): Coordinate[] => points.map(([x, y]) =>
  new Coordinate(precision.makePrecise(x), precision.makePrecise(y)),
);
const pointsOf = (coords: Coordinate[]): Vec[] => coords.map(({ x, y }) => [x, y]);

function nodeCuts(paper: MultiPolygon, paths: Vec[][]) {
  const polygons = paper.map(([outer, ...holes]) =>
    factory.createPolygon(factory.createLinearRing(coordinates(outer)), holes.map((ring) => factory.createLinearRing(coordinates(ring)))),
  );
  const surface = factory.createMultiPolygon(polygons);
  const lines = new ArrayList([]);
  for (const path of [...paper.flat(), ...paths]) {
    const coords = coordinates(path).filter((point, i, all) => i === 0 || !point.equals2D(all[i - 1]));
    if (coords.length >= 2) lines.add(factory.createLineString(coords));
  }
  // Node intersections with both the paper boundary and previously drawn slits.
  const noded = new GeometryNoder(precision).node(lines);
  const network = UnaryUnionOp.union(noded);
  const polygonizer = new Polygonizer();
  polygonizer.add(network);
  return { polygonizer, surface };
}

export function splitAlongLines(paper: MultiPolygon, paths: Vec[][]): MultiPolygon {
  if (!paper.length || !paths.length) return paper;
  const { polygonizer, surface } = nodeCuts(paper, paths);
  const faces: MultiPolygon = [];
  for (const it = polygonizer.getPolygons().iterator(); it.hasNext();) {
    const face = it.next();
    const center = InteriorPointArea.getInteriorPoint(face);
    if (!SimplePointInAreaLocator.isContained(center, surface)) continue;
    const rings: Polygon = [pointsOf(face.getExteriorRing().getCoordinates())];
    for (let i = 0; i < face.getNumInteriorRing(); i++) {
      rings.push(pointsOf(face.getInteriorRingN(i).getCoordinates()));
    }
    faces.push(rings);
  }
  if (!faces.length) throw new Error('Line cut could not reconstruct the paper');
  return faces.length === 1 ? paper : faces;
}

export function slitsWithinPaper(paper: MultiPolygon, paths: Vec[][]): Vec[][] {
  if (!paper.length || !paths.length) return [];
  const { polygonizer, surface } = nodeCuts(paper, paths);
  const slits: Vec[][] = [];
  for (const unused of [polygonizer.getDangles(), polygonizer.getCutEdges()]) {
    for (const it = unused.iterator(); it.hasNext();) {
      const line = pointsOf(it.next().getCoordinates());
      const inside = line.slice(1).every(([x, y], i) => {
        const [ax, ay] = line[i];
        const middle = new Coordinate((x + ax) / 2, (y + ay) / 2);
        return SimplePointInAreaLocator.locate(middle, surface) === Location.INTERIOR;
      });
      if (inside) slits.push(line);
    }
  }
  return slits;
}
