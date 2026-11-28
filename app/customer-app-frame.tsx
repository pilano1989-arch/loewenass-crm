'use client';
import {useEffect} from 'react';
export default function CustomerAppFrame(){useEffect(()=>{document.documentElement.dataset.customerApp='true';return()=>{delete document.documentElement.dataset.customerApp;};},[]);return null;}
