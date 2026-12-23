
/**
 * NursTown: draws a random village with a river in the middle.
 *
 * How the code runs:
 *   init              sets up WebGL once, when the page loads
 *   generateListener  reads and checks the inputs when Generate is clicked
 *   render            clears the old village and draws a new one
 *     drawRiver       river and waves
 *     drawPlaces      one house, tree or rock on each side, repeated entityNumber times
 *
 * Coordinates are WebGL coordinates: x and y go from -1 to 1 and (0,0) is the middle of the canvas.
 * */

// WebGL
var gl;
// Color and vertex buffers. Created once in processBuffers and reused for every shape,
// so that drawing many villages does not fill the GPU memory.
var cBuffer, vBuffer;

// Constant dimension values
var circleRadius =  0.08;
const MAX_CANVAS = 1.0;
const MIN_CANVAS = -1.0;
const MID = 0.0;
var RIVER_WIDTH_MAX = 0.5;
var RIVER_WIDTH_MIN = 0.1;

// Colors
const TRANSPARENCY = vec4(0, 0, 0, 0);
const HOUSE_COLOR = vec4(237,125,49, 255);
const ROOF_COLOR = vec4(197,90,17, 255);
const SMALL_ROOF_COLOR = vec4(0,0,0,255);
const TREE_RED_COLOR_D = vec4(255, 0, 0, 255);
const TREE_GREEN_COLOR_L = vec4(84,130,53, 255);
const RIVER_COLOR = vec4(1, 130, 135, 255);
const WAVE_COLOR = vec4(20,190,151, 255);
const ROCK_COLOR = vec4(165,165,165, 255);


// Limits for the values entered by the user, checked in generateListener.
// nursTown.html has the same limits on the inputs, so change both together.
const MIN_ENTITIES = 1;
const MAX_ENTITIES = 200;
const MIN_RADIUS = 0.02;
const MAX_RADIUS = 0.2;
// How many random points to try before deciding that a side is full.
// Without this limit the search never ends when there is no free space, and the page freezes.
const MAX_PLACEMENT_TRIES = 5000;

// Global variables
var riverWidth =  Math.random() * (+RIVER_WIDTH_MAX - +RIVER_WIDTH_MIN) + +RIVER_WIDTH_MIN ;
// Area where the center of a circle can be, set by updateBounds.
// "right" is the side with negative x (left on the screen), "left" is the side with positive x.
var rightSideMax, rightSideMin, leftSideMax, leftSideMin, yMax, yMin;
var selectAppleAngle = 0;
// Centers of the circles in the current village, emptied by render before each drawing
var drawnCirclesX=[];  // x values, "right" side
var drawnCirclesY=[];  // y values, "right" side
var drawnCirclesX2=[]; // x values, "left" side
var drawnCirclesY2=[]; // y values, "left" side
var entityNumber= 20;  // Number of entities on one side, default 20
var numberOfApples = 5; // number of apples.

// Init function, draw empty place
window.onload = function init() {
    var canvas = document.getElementById("gl-canvas");
    gl = WebGLUtils.setupWebGL(canvas);
    if (!gl) alert("WebGL isn't available");
    // Load shaders and initialize attribute buffers
    var program = initShaders(gl, "vertex-shader", "fragment-shader");
    gl.useProgram(program);
    // Configure WebGL
    gl.viewport(0, (- canvas.width + canvas.height) / 2, canvas.width, canvas.width);
    gl.clearColor(0.541, 0.737, 0.357, 1.0);
    gl.enable(gl.BLEND);
   gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    generateListener(program);
    render(program);
};

/**
 * Draws a new village with the current entityNumber and circleRadius.
 * Runs when the page loads and each time Generate is clicked.
 * */
function render(program) {
    updateBounds();

    // Forget the previous village. If the old circles stay in the lists, their places
    // count as full and there is soon no free space for the new ones.
    drawnCirclesX = [];
    drawnCirclesY = [];
    drawnCirclesX2 = [];
    drawnCirclesY2 = [];

    gl.clear(gl.COLOR_BUFFER_BIT);
    drawRiver(program);
    for (var i = 0; i < entityNumber; i++) {
        drawPlaces(program);
    }

    // Each list has one item per drawn entity, so its length tells how many fit.
    // The sides can differ, so the message uses the side with fewer entities.
    var placed = Math.min(drawnCirclesX.length, drawnCirclesX2.length);
    if (placed < entityNumber) {
        showMessage("Only " + placed + " of " + entityNumber + " fit on one side. Try a smaller radius.");
    } else {
        showMessage("");
    }
}

/**
 * Calculates where the center of a circle can be.
 * The center stays one radius away from the canvas edges and from the river,
 * so the whole circle is visible and never touches the water.
 * This depends on the radius, so render calls it before each drawing.
 * */
function updateBounds() {
    rightSideMax = MID - (riverWidth / 2) - circleRadius;
    rightSideMin = MIN_CANVAS + circleRadius;
    leftSideMax = MAX_CANVAS - circleRadius;
    leftSideMin = MID + (riverWidth / 2) + circleRadius;
    yMax = MAX_CANVAS - circleRadius;
    yMin = MIN_CANVAS + circleRadius;
}

/**
 * Shows a warning under the Generate button. An empty text removes the old warning.
 * */
function showMessage(text) {
    document.getElementById("Message").textContent = text;
}

/**
 * Reads the two inputs when Generate is clicked.
 * If a value is not valid it shows a message and keeps the current village.
 * */
function generateListener(program){
    var numInput = document.getElementById("EntityNumber");
    var radiusInput = document.getElementById("RadiusInput");
    var generate = document.getElementById("Generate");

    generate.addEventListener("click", function (event) {
        // Number("") is 0, so an empty input is also caught by the checks below
        var newNumber = Number(numInput.value);
        var newRadius = Number(radiusInput.value);

        if (!Number.isInteger(newNumber) || newNumber < MIN_ENTITIES || newNumber > MAX_ENTITIES) {
            showMessage("Entities must be a whole number from " + MIN_ENTITIES + " to " + MAX_ENTITIES + ".");
            return;
        }
        // Written with "not" so that NaN (text that is not a number) is rejected too
        if (!(newRadius >= MIN_RADIUS && newRadius <= MAX_RADIUS)) {
            showMessage("Radius must be from " + MIN_RADIUS + " to " + MAX_RADIUS + ".");
            return;
        }

        // Both values are valid, use them for the new village
        entityNumber = newNumber;
        circleRadius = newRadius;
        render(program);
    });

}

/**
 * Function to draw river.
 * Random river width is generated above. Then it takes that value, places the river in the middle of canvas.
 * draws it as a rectangle with giving left top point and right bottom points since we want a regular rectangle.
 * Also generates wave effect on river.
 * */
function drawRiver(program) {
    /** Coordinates of river
     * Left side =  x = mid - river width/2   y = top = 1  and x same y bottom
     * Right side =  x = mid + river width/2   y = top = 1  and x same y bottom
     * River width = randomly generated between river width max and min from constant
     * **/
    var riverX1 = MID - riverWidth/2;
    var riverY1 = MAX_CANVAS;
    var riverX2 = riverX1 + riverWidth;
    var riverY2 = MIN_CANVAS ;
    var leftTop ;
    var rightBottom;
    drawRectangle(program, vec2(riverX1, riverY1), vec2(riverX2 , riverY2), RIVER_COLOR);

    // River stripes
    for(var i = 1; i < 50 ; i++) {
        if( (i%3) === 0 ){
            leftTop = vec2(MID - (2*(riverWidth/10)), MAX_CANVAS - (((2*i)-1)*0.02) );
            rightBottom = vec2(MID - riverWidth/10 , (MAX_CANVAS- (2*i*0.02)));
        }
        else if (i%3 === 1 ) {
            leftTop = vec2(MID - riverWidth/20 , MAX_CANVAS - (((2*i)-1)*0.02));
            rightBottom = vec2(MID + riverWidth/20 , (MAX_CANVAS- (2*i*0.02)));}
        else {
            leftTop = vec2(MID + riverWidth/10, MAX_CANVAS - (((2*i)-1)*0.02) );
            rightBottom = vec2(MID +  (2*(riverWidth/10)) , (MAX_CANVAS- (2*i*0.02)));
        }

        drawRectangle(program, leftTop, rightBottom, WAVE_COLOR);
    }
}


/**
 * Draws one entity on each side of the river, first right then left.
 * Each side has its own area and its own list of circles.
 * */
function drawPlaces(program) {
    drawPlace(program, rightSideMin, rightSideMax, drawnCirclesX, drawnCirclesY);
    drawPlace(program, leftSideMin, leftSideMax, drawnCirclesX2, drawnCirclesY2);
}

/**
 * Draws one random house, tree or rock on one side of the river.
 * minX, maxX : area for the center of the circle
 * circlesX, circlesY : circles already on this side, checkOverlap adds the new one
 * Draws nothing if no free point is found after MAX_PLACEMENT_TRIES tries.
 * */
function drawPlace(program, minX, maxX, circlesX, circlesY) {
    var circleX, circleY;
    var tries = 0;

    // Try random points until one does not overlap the other circles
    do {
        if (tries++ >= MAX_PLACEMENT_TRIES) return;
        circleX = Math.random() * (maxX - minX) + minX;
        circleY = Math.random() * (yMax - yMin) + yMin;
    } while (!checkOverlap(circlesX, circlesY, circleX, circleY));

    // 1 = house, 2 = tree, 3 = rock. Because of the rounding, a tree is twice as likely.
    var selectPlaceType = Math.round(Math.random() * (+3 - +1) + +1);
    if (selectPlaceType === 1) {
        drawHouse(program, selectHouseCoordinates(circleX, circleY, circleRadius));
    } else if (selectPlaceType === 2) {
        drawTree(program, circleX, circleY, circleRadius);
    } else {
        drawRock(program, selectRockCoordinates(circleX, circleY, circleRadius));
    }
}
/****
* Check overlap simply checks if our selected points close to each other
* or their distance is long enough to draw them.
* Two circles overlap if their centers are closer than two radiuses.
* If the point is free, it is added to the lists and the function returns true.
* */
function checkOverlap ( circleArrayX , circleArrayY , x , y ,placeType)
{
    var control  = false;
    var flag = true;
        if(circleArrayX.length >= 0 ){
            for(var n = 0 ; n <= circleArrayX.length-1 ; n++ ){
                var otherX =  circleArrayX[n] ;
                var otherY = circleArrayY[n];
                var distance = dist(otherX, otherY , x, y);
                if( distance <=  (2*circleRadius) ){
                    flag = false;
                    break;
                }
            }
            if(flag)
            {
                control = true;
                circleArrayY.push(y);
                circleArrayX.push(x);
            }
        }
        else
        {
            control = true;
            circleArrayY.push(y);
            circleArrayX.push(x);
        }
    return control ;
}

/**
 Poison point select function
 selects point according to poison distribution
 written by using tutorial https://www.youtube.com/watch?v=flQgnCUxHlw

 Not finished.
 */
var r = circleRadius ;
var k = 30;
var gridRight = [];
var gridLeft = [];
var activeRight = [];
var activeLeft = [];
var w = r / Math.sqrt(2);

function poisonPointSelect()
{
    //set up
    var widthRight = (Math.abs(rightSideMin) - Math.abs(rightSideMax) )*100 ; // since it is negative
    var height = (yMax - yMin)*100 ;
    var widthLeft = (Math.abs(leftSideMax) -  Math.abs(leftSideMin))*100 ;

    var colsRight = Math.floor(widthRight/w);
    var colsLeft = Math.floor(widthLeft/w )  ;
    var rows = Math.floor(height/r) ;

    //step0
    for(var i = 0 ; i < colsRight*rows ; i++ )
    {
        gridRight[i]=-1;
    }

    for(var i = 0 ; i < colsLeft*rows ; i++ )
    {
        gridLeft[i]=-1;
    }

    //step1

    var x1 = Math.random()* Math.random() * (+rightSideMax - +rightSideMin) + +rightSideMin ;
    var x2 = Math.random()* (+leftSideMax - +leftSideMin) + +leftSideMin;
    var y1 = Math.random()* (+yMax - +yMin) + +yMin;
    var y2 = Math.random()* (+yMax - +yMin) + +yMin;
    var i1 = Math.floor((x1*100)/w ) ;
    var i2 = Math.floor((x2*100)/w ) ;
    var j1 = Math.floor((y1*100)/w ) ;
    var j2 = Math.floor((y2*100)/w );

    gridRight[i1 + (j1*colsRight)] = {x1,y1};
    gridLeft[i2 + (j2*colsRight)]  = {x2,y2};
    activeLeft.push({x2,y2}) ;
    activeRight.push({x1,y1}) ;

}

/**
 * Draw a tree function. Also calls generate apples function. Number of apples can change.
 * */
function drawTree(program, circleX , circleY ,  radius )
{
   // numberOfApples = document.getElementById("AppleNumber");
    var circleProperty  = vec2(  circleX , circleY );
    drawCircle(program, circleProperty , radius , TREE_GREEN_COLOR_L);
    generateApples(program, circleX,circleY, radius , numberOfApples );
}

/**
 * Draws red apples.
 * */
function generateApples(program, circleX,circleY, radius, numberOfApples){

    for(var i = 0 ; i < numberOfApples ; i++)
    {
        var appleCoordinates = selectAppleCoordinate(circleX,circleY,radius);
        var vector = vec2(appleCoordinates.appleX,appleCoordinates.appleY);
        drawCircle(program, vector , appleCoordinates.appleRadius1 , TREE_RED_COLOR_D );
    }
}

/**
 * Selects a random point for an apple, on a circle halfway between
 * the center and the edge of the tree.
 * */
function selectAppleCoordinate(x,y,radius){
    var appleX, appleY;
    var appleRadius1 = radius/ 2 ;
        // Any angle from 0 to 360, so apples can be on every side of the tree
        selectAppleAngle = 360 * Math.random();
        appleX = x + (appleRadius1 * Math.cos(selectAppleAngle * Math.PI / 180));
        appleY = y + (appleRadius1 * Math.sin(selectAppleAngle * Math.PI / 180));

    appleRadius1 = appleRadius1/4;
    return { appleX ,appleY, appleRadius1};

}

function drawHouse(program, coordinates)
{
    drawRotatedRectangle(program, coordinates, HOUSE_COLOR);
    generateRoof(program, coordinates, ROOF_COLOR, SMALL_ROOF_COLOR) ;
}

function drawRock(program, coordinates){
    drawRotatedRectangle(program, coordinates, ROCK_COLOR);
}

/**
* Rotates a point around a point with given angle
* cx, cy   is the point we want to rotate
* x , y is our center point
* angle is also given to this function
taken from :  https://stackoverflow.com/questions/17410809/how-to-calculate-rotation-in-2d-in-javascript
 * */
function rotate(cx, cy, x, y, angle) {
    var radians = (Math.PI / 180) * angle,
        cos = Math.cos(radians),
        sin = Math.sin(radians),
        nx = (cos * (x - cx)) - (sin * (y - cy)) + cx,
        ny = (cos * (y - cy)) + (sin * (x - cx)) + cy;
    return [nx, ny];
}

/**
* Wants to select house coordinates
* Takes center point generated, selects a
* point on it then rotates is with 90 degree to generate
* coordinates, returns coordinates
* */
function selectHouseCoordinates(x,y,radius)
{
    var houseCoordinates = [];

    var angle = 90;
    var angleFirst =  45*( Math.random() * (+2 - +0) + +0 ) ;
    var xValueOnCircle = x + (radius * Math.cos(angleFirst * Math.PI / 180));
    var yValueOnCircle = y + (radius * Math.sin(angleFirst * Math.PI / 180));
    houseCoordinates.push(xValueOnCircle);
    houseCoordinates.push(yValueOnCircle);

    // select 2nd point
    var newArray = rotate(x,y,xValueOnCircle,yValueOnCircle,angle);
    var newX = newArray[0];
    var newY = newArray[1];
    houseCoordinates.push(newX);
    houseCoordinates.push(newY);

    // select 3rd point
    newArray = rotate(x,y,newX,newY,angle);
    newX = newArray[0];
    newY = newArray[1];
    houseCoordinates.push(newX);
    houseCoordinates.push(newY);

    // select 4th point

    newArray = rotate(x,y,newX,newY,angle);
    newX = newArray[0];
    newY = newArray[1];
    houseCoordinates.push(newX);
    houseCoordinates.push(newY);
    return houseCoordinates;
}

/**
* Function to generate roof, takes house coordinates,
* to generate darker half, finds mid point of two verticies and then generates
* darker half of roof.
* To generate chimmney, it takes quarter points of darker half then generates
* black chimney
* */
function generateRoof(program, coordinates, roof_color, smaller_roof_color){
    var roofRectangle =[];

    //x,y 1
    var coordx1 = coordinates[0] ;
    var coordy1 = coordinates[1] ;

    //x,y 2
    var coordx2 = coordinates[2] ;
    var coordy2 = coordinates[3] ;

    //x,y 3
    var coordx3 = coordinates[4] ;
    var coordy3 = coordinates[5] ;

    //x,y 4
    var coordx4 = coordinates[6] ;
    var coordy4 = coordinates[7] ;

    // The darker half starts at the middle of the house. These are the middle points
    // of edge 1-2 and edge 3-4. A plain average is also correct when the house is on
    // the y = 0 line, where one corner is positive and the other is negative.
    var roofX1 = (coordx1 + coordx2) / 2;
    var roofY1 = (coordy1 + coordy2) / 2;
    var roofX2 = (coordx3 + coordx4) / 2;
    var roofY2 = (coordy3 + coordy4) / 2;

    roofRectangle.push(roofX1);
    roofRectangle.push(roofY1);

    roofRectangle.push(roofX2);
    roofRectangle.push(roofY2);

    roofRectangle.push(coordx4);
    roofRectangle.push(coordy4);

    roofRectangle.push(coordx1);
    roofRectangle.push(coordy1);

    drawRotatedRectangle(program, roofRectangle, roof_color ) ;

    // Finds a point on the darker half, so the chimney turns together with the house.
    // along  : 0 is the edge with corner 1, 1 is the edge with corner 4
    // across : 0 is the outer edge of the house, 1 is the middle of the house
    function roofPoint(along, across) {
        var outerX = coordx1 + (coordx4 - coordx1) * along;
        var outerY = coordy1 + (coordy4 - coordy1) * along;
        var innerX = roofX1 + (roofX2 - roofX1) * along;
        var innerY = roofY1 + (roofY2 - roofY1) * along;
        return [outerX + (innerX - outerX) * across, outerY + (innerY - outerY) * across];
    }

    // Four corners of the chimney, a small square near corner 1
    var chimneyRectangle = [].concat(
        roofPoint(0.15, 0.3), roofPoint(0.35, 0.3), roofPoint(0.35, 0.7), roofPoint(0.15, 0.7)
    );
    drawRotatedRectangle(program, chimneyRectangle, smaller_roof_color);
}

/**
* Function to generate rock's coordinates,
*
* same as house coordinates, takes center point and radius.
*
* Selects a random point on circle then rotates it around the center with a random
* angle generated in function. Therefore, we get a non same version rocks.
*
* */
function selectRockCoordinates(x,y,radius)
{
    var rockCoordinates = [];
    var angle1 = 55;
    var angleFirst1 = 15*( Math.random() * (+4 - +0) + +0 ) ;
    var xValueOnCircle1 = x + (radius * Math.cos(angleFirst1 * Math.PI / 180));
    var yValueOnCircle1 = y + (radius * Math.sin(angleFirst1 * Math.PI / 180));
    rockCoordinates.push(xValueOnCircle1);
    rockCoordinates.push(yValueOnCircle1);

    // select 2nd point
    var newArray1 = rotate(x,y,xValueOnCircle1,yValueOnCircle1,angle1);
    var newX1 = newArray1[0];
    var newY1 = newArray1[1];

    rockCoordinates.push(newX1);
    rockCoordinates.push(newY1);

    // select 3rd point

    newArray1 = rotate(x,y,newX1,newY1,angle1);
    newX1 = newArray1[0];
    newY1 = newArray1[1];
    rockCoordinates.push(newX1);
    rockCoordinates.push(newY1);

    // select 4th point

    newArray1 = rotate(x,y,newX1,newY1,angle1);
    newX1 = newArray1[0];
    newY1 = newArray1[1];
    rockCoordinates.push(newX1);
    rockCoordinates.push(newY1);

    return rockCoordinates;
}

/**
 Generic circle draw function
 */
function drawCircle(program, center, radius, color1) {
    var polyCount = 32;
    var vertices = [];
    var colors = [];
    var i;

    vertices.push(vec2(center[0], center[1]));
    for(i = 0; i < polyCount + 1; i++) {
        var x = radius * Math.cos(i * 2 * Math.PI / polyCount) + center[0];
        var y = radius * Math.sin(i * 2 * Math.PI / polyCount) + center[1];
        vertices.push(vec2(x, y));
    }

    colors.push(vec4(color1));
    for(i = 0; i < polyCount + 1; i++) {
        colors.push(vec4(color1));
    }

    processBuffers(program, colors, vertices);
    gl.drawArrays(gl.TRIANGLE_FAN, 0, polyCount + 2);
}

/**
 Generic rectangle draw function - proper rectangle
 */
function drawRectangle(program, pos1, pos2, color) {
    // Vertices of rectangle
    var vertices = [
        vec2(pos1[0], pos2[1]),
        vec2(pos1[0], pos1[1]),
        vec2(pos2[0], pos1[1]),
        vec2(pos2[0], pos2[1] )
    ];
    // Color of rectangle
    var colors = [ color,  color,  color, color ];

    processBuffers(program, colors, vertices);
    gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
}

/**
 Same generic rectangle draw function with given all points as rotated.
 */
function drawRotatedRectangle(program, rectanglePoints, color) {
    // Vertices of rectangle
    var vertices = [
        vec2(rectanglePoints[0], rectanglePoints[1]),
        vec2(rectanglePoints[2], rectanglePoints[3]),
        vec2(rectanglePoints[4], rectanglePoints[5]),
        vec2(rectanglePoints[6], rectanglePoints[7])
    ];
    // Color of rectangle
    var colors = [ color,  color,  color, color ];

    processBuffers(program, colors, vertices);
    gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
}
/**
 Sends the colors and vertices of one shape to the GPU.
 The same two buffers are used for every shape: bufferData replaces the old data,
 and the shape is drawn before the next one comes. */
function processBuffers(program, colors, vertices) {
    // Load the color data into the GPU
    if (!cBuffer) cBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cBuffer );
    gl.bufferData(gl.ARRAY_BUFFER, flatten(colors), gl.STATIC_DRAW);

    // Associate out vertex color variables with our color buffer
    var vColor = gl.getAttribLocation(program, "vColor");
    gl.vertexAttribPointer(vColor, 4, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(vColor);

    // Load the vertex data into the GPU
    if (!vBuffer) vBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, flatten(vertices), gl.STATIC_DRAW);

    // Associate out shader variables with our data buffer
    var vPosition = gl.getAttribLocation(program, "vPosition");
    gl.vertexAttribPointer(vPosition, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(vPosition);
}

/***
 Function to calculate distance between two points.
 Keep the signs of x and y: with absolute values, (0.5, 0.5) and (0.5, -0.5)
 look like the same point even though they are far from each other.
 */
function dist(x1,y1,x2,y2){

    var dx = x1 - x2;
    var dy = y1 - y2;

    var result = Math.sqrt( ((dx*dx) + (dy*dy)) ) ;
    return result;

}

