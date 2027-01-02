#pragma once
// Just enough of the Mac headers for the AE SDK to compile on Linux, so ae/tests/motion.js can run each effect's ParamsSetup.
#include <cstdint>
#include <cstring>
#include <cmath>
typedef const void* CFStringRef; typedef void* CFBundleRef; typedef unsigned char Boolean; typedef int32_t OSStatus; typedef unsigned short UniChar; typedef long CFIndex; typedef struct{float x,y;}CGPoint; typedef void* CGContextRef; typedef short SInt16;typedef int32_t SInt32;
typedef int32_t Fixed; typedef char** Handle; typedef char* Ptr; typedef uint32_t OSType; typedef uint32_t UInt32; typedef uint16_t UInt16; typedef uint8_t UInt8; typedef struct{short top,left,bottom,right;} Rect; typedef struct{short v,h;} Point; typedef struct{unsigned short red,green,blue;} RGBColor; typedef short OSErr; typedef uint32_t FourCharCode; typedef unsigned char Str255[256]; typedef struct {int a;} EventRecord; typedef void* WindowRef; typedef struct {int a;} FSSpec; typedef void* CGrafPtr;
